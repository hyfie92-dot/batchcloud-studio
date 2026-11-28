import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  History,
  Image as ImageIcon,
  ImagePlus,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { Batch, TimestampNote } from '../types/batch';
import { computeBatchStats } from '../data/sampleData';

export type ModelTaskType = 'text' | 'vision' | 'code' | 'other';

export interface ChatImageAttachment {
  id: string;
  name: string;
  mimeType: string;
  dataUrl: string;
  sizeBytes: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: ChatImageAttachment[];
  timestamp: string;
  actionHash?: string;
  actionLabel?: string;
}

export interface CustomModelConfig {
  id: string;
  label: string;
  endpointUrl: string;
  modelName: string;
  bearerToken: string;
  taskType: ModelTaskType;
  supportsImageUpload: boolean;
}

/**
 * Pluggable model adapter signature:
 * Replace or pass `onSendMessage` to connect your own local or hosted model.
 */
export type CustomChatbotHandler = (
  prompt: string,
  history: ChatMessage[],
  config: CustomModelConfig
) => Promise<string>;

interface StudyChatbotProps {
  batches: Batch[];
  timestampNotes: TimestampNote[];
  onNavigateHash: (hash: string) => void;
  onSendMessage?: CustomChatbotHandler;
}

const LEGACY_CHAT_KEY = 'vidcloud_chatbot_history_v1';
const LEGACY_CONFIG_KEY = 'vidcloud_chatbot_config_v1';
const MODELS_STORAGE_KEY = 'vidcloud_chatbot_models_v2';
const ACTIVE_MODEL_STORAGE_KEY = 'vidcloud_chatbot_active_model_v2';
const HISTORIES_STORAGE_KEY = 'vidcloud_chatbot_histories_v2';

const MAX_IMAGES_PER_MESSAGE = 4;
const MAX_MESSAGES_PER_MODEL = 40;

const TASK_TYPE_LABELS: Record<ModelTaskType, string> = {
  text: 'Text & General',
  vision: 'Vision (Image + Text)',
  code: 'Code & Math',
  other: 'Other Task',
};

const DEFAULT_MODELS: CustomModelConfig[] = [
  {
    id: 'model-workspace',
    label: 'Workspace Helper',
    endpointUrl: '',
    modelName: 'local-workspace',
    bearerToken: '',
    taskType: 'text',
    supportsImageUpload: false,
  },
  {
    id: 'model-text-custom',
    label: 'Text Model',
    endpointUrl: '',
    modelName: '',
    bearerToken: '',
    taskType: 'text',
    supportsImageUpload: false,
  },
  {
    id: 'model-vision-custom',
    label: 'Vision Model',
    endpointUrl: '',
    modelName: '',
    bearerToken: '',
    taskType: 'vision',
    supportsImageUpload: true,
  },
];

function createWelcomeMessage(model?: CustomModelConfig): ChatMessage {
  const isVision = Boolean(model?.supportsImageUpload);
  const label = model?.label || 'Study Assistant';
  const hasEndpoint = Boolean(model?.endpointUrl.trim());

  let content: string;
  if (hasEndpoint) {
    content = isVision
      ? `${label} is ready with image upload enabled. Ask a question or attach lecture screenshots/notes.`
      : `${label} is ready for ${TASK_TYPE_LABELS[model?.taskType || 'text'].toLowerCase()} tasks.`;
  } else if (model?.id === 'model-workspace') {
    content =
      'Workspace Helper is active (offline mode). Ask about your batches, pending DPPs, or saved notes—or switch/add your own model in the bar above.';
  } else {
    content = isVision
      ? `${label} (image-capable slot) is selected. Connect your own endpoint URL in settings above, or test attaching images now.`
      : `${label} (${TASK_TYPE_LABELS[model?.taskType || 'text']} slot) is selected. Add your own endpoint URL in settings above when ready.`;
  }

  return {
    id: `msg-welcome-${model?.id || 'default'}`,
    role: 'assistant',
    content,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

function loadInitialModels(): CustomModelConfig[] {
  try {
    const raw = localStorage.getItem(MODELS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CustomModelConfig>[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((m, idx) => {
          const taskType: ModelTaskType =
            m.taskType === 'vision' ||
            m.taskType === 'code' ||
            m.taskType === 'other' ||
            m.taskType === 'text'
              ? m.taskType
              : m.supportsImageUpload
                ? 'vision'
                : 'text';
          return {
            id: m.id || `model-${idx + 1}`,
            label: m.label?.trim() || `Model ${idx + 1}`,
            endpointUrl: m.endpointUrl || '',
            modelName: m.modelName || '',
            bearerToken: m.bearerToken || '',
            taskType,
            supportsImageUpload: Boolean(m.supportsImageUpload),
          };
        });
      }
    }

    // Migrate legacy single-model config if present
    const legacyRaw = localStorage.getItem(LEGACY_CONFIG_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as {
        endpointUrl?: string;
        modelName?: string;
        bearerToken?: string;
      };
      if (legacy.endpointUrl || legacy.modelName) {
        return DEFAULT_MODELS.map((m) =>
          m.id === 'model-text-custom'
            ? {
                ...m,
                label: legacy.modelName?.trim() || 'Custom Model',
                endpointUrl: legacy.endpointUrl || '',
                modelName: legacy.modelName || '',
                bearerToken: legacy.bearerToken || '',
              }
            : m
        );
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_MODELS;
}

function loadInitialHistories(models: CustomModelConfig[]): Record<string, ChatMessage[]> {
  const result: Record<string, ChatMessage[]> = {};
  try {
    const raw = localStorage.getItem(HISTORIES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, ChatMessage[]>;
      if (parsed && typeof parsed === 'object') {
        for (const [key, list] of Object.entries(parsed)) {
          if (Array.isArray(list) && list.length > 0) {
            result[key] = list;
          }
        }
      }
    } else {
      // Migrate legacy chat history into Workspace Helper
      const legacyChatRaw = localStorage.getItem(LEGACY_CHAT_KEY);
      if (legacyChatRaw) {
        const parsedLegacy = JSON.parse(legacyChatRaw) as ChatMessage[];
        if (Array.isArray(parsedLegacy) && parsedLegacy.length > 0) {
          result['model-workspace'] = parsedLegacy;
        }
      }
    }
  } catch {
    // ignore storage errors
  }

  for (const model of models) {
    if (!result[model.id] || result[model.id].length === 0) {
      result[model.id] = [createWelcomeMessage(model)];
    }
  }
  return result;
}

function persistHistoriesSafely(histories: Record<string, ChatMessage[]>) {
  const trimmed: Record<string, ChatMessage[]> = {};
  for (const [modelId, list] of Object.entries(histories)) {
    trimmed[modelId] = list.slice(-MAX_MESSAGES_PER_MODEL);
  }
  try {
    localStorage.setItem(HISTORIES_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // If image attachments fill localStorage quota, strip oldest image payloads first
    try {
      const light: Record<string, ChatMessage[]> = {};
      for (const [modelId, list] of Object.entries(trimmed)) {
        light[modelId] = list.slice(-15).map((msg, idx, arr) =>
          idx < arr.length - 3 && msg.images?.length
            ? {
                ...msg,
                images: undefined,
                content: msg.content
                  ? `${msg.content}\n[Image attachment trimmed for storage]`
                  : '[Image attachment trimmed for storage]',
              }
            : msg
        );
      }
      localStorage.setItem(HISTORIES_STORAGE_KEY, JSON.stringify(light));
    } catch {
      // ignore unrecoverable storage quota errors
    }
  }
}

async function readImageFileAsAttachment(file: File): Promise<ChatImageAttachment> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Compress oversized images so multiple screenshots fit cleanly in chat history
  if (file.size > 380_000 && rawDataUrl) {
    try {
      const compressed = await new Promise<string>((resolve) => {
        const img = new Image();
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.drawImage(img, 0, 0, w, h);
          const out = canvas.toDataURL('image/jpeg', 0.84);
          resolve(out.length < rawDataUrl.length ? out : rawDataUrl);
        };
        img.onerror = () => resolve(rawDataUrl);
        img.src = rawDataUrl;
      });
      return {
        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name || 'image.jpg',
        mimeType: compressed.startsWith('data:image/jpeg') ? 'image/jpeg' : file.type || 'image/png',
        dataUrl: compressed,
        sizeBytes: compressed.length,
      };
    } catch {
      // fallback to raw
    }
  }

  return {
    id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: file.name || 'image.png',
    mimeType: file.type || 'image/png',
    dataUrl: rawDataUrl,
    sizeBytes: file.size,
  };
}

export function StudyChatbot({
  batches,
  timestampNotes,
  onNavigateHash,
  onSendMessage,
}: StudyChatbotProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [showConfig, setShowConfig] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [input, setInput] = useState('');
  const [pendingImages, setPendingImages] = useState<ChatImageAttachment[]>([]);
  const [isChatDraggingImage, setIsChatDraggingImage] = useState(false);
  const [previewImage, setPreviewImage] = useState<ChatImageAttachment | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [models, setModels] = useState<CustomModelConfig[]>(() => loadInitialModels());
  const [activeModelId, setActiveModelId] = useState<string>(() => {
    try {
      const savedId = localStorage.getItem(ACTIVE_MODEL_STORAGE_KEY);
      if (savedId) return savedId;
    } catch {
      // ignore
    }
    return DEFAULT_MODELS[0].id;
  });
  const [historiesByModel, setHistoriesByModel] = useState<Record<string, ChatMessage[]>>(() =>
    loadInitialHistories(loadInitialModels())
  );

  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const activeModel = useMemo(
    () => models.find((m) => m.id === activeModelId) || models[0],
    [models, activeModelId]
  );

  const activeMessages = useMemo(
    () => historiesByModel[activeModel.id] || [createWelcomeMessage(activeModel)],
    [historiesByModel, activeModel]
  );

  useEffect(() => {
    try {
      localStorage.setItem(MODELS_STORAGE_KEY, JSON.stringify(models));
    } catch {
      // ignore
    }
  }, [models]);

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_MODEL_STORAGE_KEY, activeModel.id);
    } catch {
      // ignore
    }
  }, [activeModel.id]);

  useEffect(() => {
    persistHistoriesSafely(historiesByModel);
  }, [historiesByModel]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [activeMessages, activeModel.id, isOpen]);

  // Clear pending images whenever switching to a model that does not support image upload
  useEffect(() => {
    if (!activeModel.supportsImageUpload && pendingImages.length > 0) {
      setPendingImages([]);
    }
    setIsChatDraggingImage(false);
  }, [activeModel.id, activeModel.supportsImageUpload, pendingImages.length]);

  const activeStats = useMemo(() => {
    const activeBatches = batches.filter((b) => !b.archived);
    const archivedBatches = batches.filter((b) => b.archived);
    const pendingDpps: Array<{ title: string; batchId: string }> = [];
    const bookmarkedCount = activeBatches.reduce((acc, b) => {
      let c = 0;
      b.subjects.forEach((s) =>
        s.chapters.forEach((ch) => {
          ch.lectures.forEach((l) => {
            if (l.bookmarked) c += 1;
          });
          ch.dpps.forEach((d) => {
            if (d.completedScore === undefined) {
              pendingDpps.push({ title: d.title, batchId: b.id });
            }
          });
        })
      );
      return acc + c;
    }, 0);

    return { activeBatches, archivedBatches, pendingDpps, bookmarkedCount };
  }, [batches]);

  const switchModelFast = (modelId: string) => {
    setActiveModelId(modelId);
    setHistoriesByModel((prev) => {
      if (prev[modelId] && prev[modelId].length > 0) return prev;
      const target = models.find((m) => m.id === modelId);
      return {
        ...prev,
        [modelId]: [createWelcomeMessage(target)],
      };
    });
  };

  const updateActiveModel = (patch: Partial<CustomModelConfig>) => {
    setModels((prev) =>
      prev.map((m) => (m.id === activeModel.id ? { ...m, ...patch } : m))
    );
  };

  const handleAddModelProfile = (supportsImage: boolean) => {
    const nextNum = models.length + 1;
    const newId = `model-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
    const newModel: CustomModelConfig = {
      id: newId,
      label: supportsImage ? `Vision Model ${nextNum}` : `Text Model ${nextNum}`,
      endpointUrl: '',
      modelName: '',
      bearerToken: '',
      taskType: supportsImage ? 'vision' : 'text',
      supportsImageUpload: supportsImage,
    };
    setModels((prev) => [...prev, newModel]);
    setHistoriesByModel((prev) => ({
      ...prev,
      [newId]: [createWelcomeMessage(newModel)],
    }));
    setActiveModelId(newId);
    setShowHistory(false);
    setShowConfig(true);
  };

  const handleDeleteModelProfile = (modelId: string) => {
    if (models.length <= 1) return;
    const remaining = models.filter((m) => m.id !== modelId);
    setModels(remaining);
    setHistoriesByModel((prev) => {
      const next = { ...prev };
      delete next[modelId];
      return next;
    });
    if (activeModel.id === modelId && remaining[0]) {
      setActiveModelId(remaining[0].id);
    }
  };

  const clearModelHistory = (modelId: string) => {
    const target = models.find((m) => m.id === modelId);
    setHistoriesByModel((prev) => ({
      ...prev,
      [modelId]: [createWelcomeMessage(target)],
    }));
  };

  const handleAttachImageFiles = async (files: File[]) => {
    if (!activeModel.supportsImageUpload) return;
    const imageFiles = files.filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    const slotsLeft = Math.max(0, MAX_IMAGES_PER_MESSAGE - pendingImages.length);
    const chosen = imageFiles.slice(0, slotsLeft);
    if (chosen.length === 0) return;

    const attachments = await Promise.all(chosen.map(readImageFileAsAttachment));
    setPendingImages((prev) => [...prev, ...attachments].slice(0, MAX_IMAGES_PER_MESSAGE));
  };

  const buildLocalWorkspaceReply = (
    query: string,
    attachedCount: number,
    model: CustomModelConfig
  ): { text: string; actionHash?: string; actionLabel?: string } => {
    const q = query.toLowerCase();

    if (attachedCount > 0) {
      return {
        text: `Received ${attachedCount} image${attachedCount === 1 ? '' : 's'}${query ? ` with prompt: "${query}"` : ''}.\n\nConfigure your ${model.label} endpoint URL in Connector Settings above to send multimodal image + text payloads directly to your model.`,
      };
    }

    if (q.includes('batch') || q.includes('course') || q.includes('active')) {
      const lines = activeStats.activeBatches.slice(0, 4).map((b) => {
        const st = computeBatchStats(b);
        return `• ${b.title} (${st.progressPercent}% · ${st.watchedCount}/${st.lectureCount} lectures)`;
      });
      return {
        text:
          lines.length > 0
            ? `Active Batches (${activeStats.activeBatches.length}, plus ${activeStats.archivedBatches.length} archived):\n${lines.join('\n')}`
            : 'No active batches found. Create or unarchive a batch to begin.',
        actionHash: '#batches',
        actionLabel: 'Open Batches',
      };
    }

    if (q.includes('dpp') || q.includes('quiz') || q.includes('test')) {
      const sample = activeStats.pendingDpps.slice(0, 4).map((d) => `• ${d.title}`);
      return {
        text:
          sample.length > 0
            ? `You have ${activeStats.pendingDpps.length} unsolved DPP(s):\n${sample.join('\n')}`
            : 'All available DPPs in your active batches have recorded scores.',
        actionHash: activeStats.pendingDpps[0]
          ? `#batch/${encodeURIComponent(activeStats.pendingDpps[0].batchId)}`
          : '#dashboard',
        actionLabel: activeStats.pendingDpps[0] ? 'Open Batch DPPs' : 'View Analytics',
      };
    }

    if (q.includes('bookmark') || q.includes('saved') || q.includes('note')) {
      return {
        text: `You currently have ${activeStats.bookmarkedCount} bookmarked lecture(s) and ${timestampNotes.length} timestamped note(s).`,
        actionHash: '#bookmarks',
        actionLabel: 'Open Saved & Notes',
      };
    }

    if (q.includes('model') || q.includes('connect') || q.includes('api')) {
      return {
        text:
          'To connect your own model, click the connector settings icon at the top of this chat drawer to configure endpoints, set whether a model supports image upload, or add more model slots.',
      };
    }

    return {
      text: `Received on "${model.label}": "${query}"\n\nNo external endpoint is configured for this model yet. Open Connector Settings above to connect your own model URL, or pass an \`onSendMessage\` prop to StudyChatbot.`,
    };
  };

  const sendMessage = async (rawText: string, overrideImages?: ChatImageAttachment[]) => {
    const trimmed = rawText.trim();
    const imagesToSend = activeModel.supportsImageUpload
      ? overrideImages ?? pendingImages
      : [];

    if ((!trimmed && imagesToSend.length === 0) || isSending) return;

    const targetModel = activeModel;
    const nowLabel = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    const userMsg: ChatMessage = {
      id: `msg-u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      images: imagesToSend.length > 0 ? imagesToSend : undefined,
      timestamp: nowLabel,
    };

    const nextHistory = [...activeMessages, userMsg];
    setHistoriesByModel((prev) => ({
      ...prev,
      [targetModel.id]: nextHistory,
    }));
    setInput('');
    if (!overrideImages) {
      setPendingImages([]);
    }
    setIsSending(true);

    try {
      let replyText = '';
      let actionHash: string | undefined;
      let actionLabel: string | undefined;

      if (onSendMessage) {
        replyText = await onSendMessage(trimmed, nextHistory, targetModel);
      } else if (targetModel.endpointUrl.trim()) {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
        };
        if (targetModel.bearerToken.trim()) {
          headers.Authorization = `Bearer ${targetModel.bearerToken.trim()}`;
        }

        const serializedMessages = nextHistory.map((m) => {
          if (targetModel.supportsImageUpload && m.images && m.images.length > 0) {
            return {
              role: m.role,
              content: [
                ...(m.content ? [{ type: 'text', text: m.content }] : []),
                ...m.images.map((img) => ({
                  type: 'image_url',
                  image_url: { url: img.dataUrl },
                })),
              ],
            };
          }
          return {
            role: m.role,
            content: m.content,
          };
        });

        const res = await fetch(targetModel.endpointUrl.trim(), {
          method: 'POST',
          headers,
          body: JSON.stringify({
            model: targetModel.modelName.trim() || undefined,
            taskType: targetModel.taskType,
            messages: serializedMessages,
          }),
        });

        if (!res.ok) {
          throw new Error(`Endpoint returned HTTP ${res.status}`);
        }
        const data = (await res.json()) as {
          reply?: string;
          content?: string;
          choices?: Array<{ message?: { content?: string } }>;
        };
        replyText =
          data.choices?.[0]?.message?.content ||
          data.reply ||
          data.content ||
          JSON.stringify(data);
      } else {
        const local = buildLocalWorkspaceReply(
          trimmed,
          imagesToSend.length,
          targetModel
        );
        replyText = local.text;
        actionHash = local.actionHash;
        actionLabel = local.actionLabel;
      }

      const assistantMsg: ChatMessage = {
        id: `msg-a-${Date.now()}`,
        role: 'assistant',
        content: replyText,
        timestamp: new Date().toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        actionHash,
        actionLabel,
      };
      setHistoriesByModel((prev) => ({
        ...prev,
        [targetModel.id]: [...(prev[targetModel.id] || nextHistory), assistantMsg],
      }));
    } catch (err) {
      const errMessage =
        err instanceof Error ? err.message : 'Unable to reach custom model endpoint.';
      setHistoriesByModel((prev) => ({
        ...prev,
        [targetModel.id]: [
          ...(prev[targetModel.id] || nextHistory),
          {
            id: `msg-err-${Date.now()}`,
            role: 'assistant',
            content: `Model endpoint error (${targetModel.label}): ${errMessage}. Verify the URL and CORS headers in Connector Settings.`,
            timestamp: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ],
      }));
    } finally {
      setIsSending(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const getUserMessageCount = (modelId: string) => {
    const list = historiesByModel[modelId] || [];
    return list.filter((m) => m.role === 'user').length;
  };

  return (
    <>
      {/* Floating Chat Launcher */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open study chatbot"
          className="fixed bottom-18 md:bottom-6 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white shadow-xl shadow-indigo-950/40 transition-transform hover:scale-[1.02] whitespace-nowrap"
        >
          <MessageSquare className="w-4 h-4" />
          <span className="text-xs font-medium">Study Chat</span>
        </button>
      )}

      {/* Chatbot Drawer Panel */}
      {isOpen && (
        <section
          aria-label="Study Assistant Chat"
          onDragOver={(e) => {
            if (!activeModel.supportsImageUpload) return;
            const hasFiles = Array.from(e.dataTransfer.types || []).includes('Files');
            if (!hasFiles) return;
            e.preventDefault();
            e.stopPropagation();
            setIsChatDraggingImage(true);
          }}
          onDragLeave={(e) => {
            if (!activeModel.supportsImageUpload) return;
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setIsChatDraggingImage(false);
            }
          }}
          onDrop={(e) => {
            if (!activeModel.supportsImageUpload) return;
            const droppedFiles = Array.from(e.dataTransfer.files || []);
            const hasImages = droppedFiles.some((f) => f.type.startsWith('image/'));
            if (!hasImages) return;
            e.preventDefault();
            e.stopPropagation();
            setIsChatDraggingImage(false);
            void handleAttachImageFiles(droppedFiles);
          }}
          className="fixed bottom-16 md:bottom-5 right-3 sm:right-5 z-50 w-[calc(100vw-1.5rem)] sm:w-[430px] h-[590px] max-h-[85vh] rounded-2xl bg-white dark:bg-[#0F1015] border border-slate-200 dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Chat Header */}
          <div className="px-4 py-2.5 border-b border-slate-200 dark:border-zinc-800/90 flex items-center justify-between gap-2 bg-slate-50 dark:bg-[#09090B]">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-indigo-500 shrink-0" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                  Study Assistant
                </h2>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                {activeModel.endpointUrl.trim()
                  ? `${activeModel.label} · ${activeModel.modelName.trim() || 'Connected'}`
                  : `${activeModel.label} · ${
                      activeModel.supportsImageUpload ? 'Vision ready' : TASK_TYPE_LABELS[activeModel.taskType]
                    }`}
              </p>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowHistory((h) => !h);
                  setShowConfig(false);
                }}
                title="Per-model chat history"
                aria-label="Per-model chat history"
                className={`p-1.5 rounded-lg transition-colors ${
                  showHistory
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800'
                }`}
              >
                <History className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfig((s) => !s);
                  setShowHistory(false);
                }}
                title="Model connector settings"
                aria-label="Model connector settings"
                className={`p-1.5 rounded-lg transition-colors ${
                  showConfig
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => clearModelHistory(activeModel.id)}
                title={`Reset ${activeModel.label} chat`}
                aria-label="Reset conversation"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close chat"
                aria-label="Close chat"
                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-zinc-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Fast Model Switcher Bar */}
          <div className="px-3 py-2 border-b border-slate-200 dark:border-zinc-800/80 bg-white dark:bg-[#0C0D12] flex items-center gap-1.5 overflow-x-auto">
            {models.map((model) => {
              const isSelected = model.id === activeModel.id;
              const promptCount = getUserMessageCount(model.id);
              return (
                <button
                  key={model.id}
                  type="button"
                  onClick={() => switchModelFast(model.id)}
                  title={`${model.label} (${
                    model.supportsImageUpload ? 'Supports images' : TASK_TYPE_LABELS[model.taskType]
                  })`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                    isSelected
                      ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs'
                      : 'border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#13141C] text-slate-700 dark:text-zinc-300 hover:border-indigo-500/50'
                  }`}
                >
                  {model.supportsImageUpload && (
                    <ImageIcon
                      className={`w-3 h-3 shrink-0 ${
                        isSelected ? 'text-indigo-100' : 'text-indigo-500'
                      }`}
                    />
                  )}
                  <span className="max-w-[110px] truncate">{model.label}</span>
                  {promptCount > 0 && (
                    <span
                      className={`font-mono text-[10px] tabular-nums ${
                        isSelected ? 'text-indigo-100' : 'text-slate-400 dark:text-zinc-500'
                      }`}
                    >
                      · {promptCount}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => handleAddModelProfile(false)}
              title="Add another custom model"
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-dashed border-slate-300 dark:border-zinc-700 text-slate-500 dark:text-zinc-400 hover:border-indigo-500/60 hover:text-indigo-500 whitespace-nowrap shrink-0"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>
          </div>

          {/* Per-Model Chat History Drawer */}
          {showHistory && (
            <div className="p-3.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/95 dark:bg-[#0B0C10] space-y-2.5 text-xs max-h-60 overflow-y-auto">
              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-900 dark:text-white">
                  Chat History by Model
                </span>
                <button
                  type="button"
                  onClick={() => setShowHistory(false)}
                  className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                >
                  Close
                </button>
              </div>

              <div className="space-y-1.5">
                {models.map((model) => {
                  const list = historiesByModel[model.id] || [];
                  const lastMsg = list[list.length - 1];
                  const userTurns = getUserMessageCount(model.id);
                  const isCurrent = model.id === activeModel.id;
                  return (
                    <div
                      key={model.id}
                      className={`rounded-lg border p-2.5 flex items-start justify-between gap-2 transition-colors ${
                        isCurrent
                          ? 'border-indigo-500/60 bg-indigo-50/60 dark:bg-indigo-950/20'
                          : 'border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#12131A]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          switchModelFast(model.id);
                          setShowHistory(false);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900 dark:text-white truncate">
                            {model.label}
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 dark:text-zinc-400 shrink-0">
                            {model.supportsImageUpload ? '· Image + Text' : `· ${model.taskType}`}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-indigo-500 shrink-0">
                            ({userTurns} prompt{userTurns === 1 ? '' : 's'})
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11px] text-slate-500 dark:text-zinc-400 truncate">
                          {lastMsg?.content ||
                            (lastMsg?.images?.length ? '[Image attached]' : 'No messages yet')}
                        </p>
                      </button>

                      {userTurns > 0 && (
                        <button
                          type="button"
                          onClick={() => clearModelHistory(model.id)}
                          title={`Clear ${model.label} history`}
                          aria-label={`Clear ${model.label} history`}
                          className="p-1 rounded text-slate-400 hover:text-rose-500 shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Model Connector & Capability Panel (User-configurable, zero hardcoded AI APIs) */}
          {showConfig && (
            <div className="p-3.5 border-b border-slate-200 dark:border-zinc-800 bg-slate-50/90 dark:bg-[#0B0C10] space-y-2.5 text-xs max-h-72 overflow-y-auto">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-slate-900 dark:text-white truncate">
                  Configure: {activeModel.label}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleAddModelProfile(true)}
                    className="text-[11px] text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                  >
                    + Vision Model
                  </button>
                  {models.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDeleteModelProfile(activeModel.id)}
                      className="text-[11px] text-rose-500 hover:underline"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 dark:text-zinc-400 mb-1">
                    Switcher Name
                  </label>
                  <input
                    type="text"
                    value={activeModel.label}
                    onChange={(e) => updateActiveModel({ label: e.target.value })}
                    placeholder="e.g. My Vision Model"
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-mono text-slate-500 dark:text-zinc-400 mb-1">
                    Task Type
                  </label>
                  <select
                    value={activeModel.taskType}
                    onChange={(e) => {
                      const nextTask = e.target.value as ModelTaskType;
                      updateActiveModel({
                        taskType: nextTask,
                        supportsImageUpload: nextTask === 'vision',
                      });
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 text-[11px]"
                  >
                    <option value="text">Text &amp; General</option>
                    <option value="vision">Vision (Image + Text)</option>
                    <option value="code">Code &amp; Math</option>
                    <option value="other">Other Task</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 cursor-pointer">
                <span className="text-[11px] text-slate-700 dark:text-zinc-300">
                  Enable image upload for this model
                </span>
                <input
                  type="checkbox"
                  checked={activeModel.supportsImageUpload}
                  onChange={(e) =>
                    updateActiveModel({
                      supportsImageUpload: e.target.checked,
                      taskType:
                        e.target.checked && activeModel.taskType === 'text'
                          ? 'vision'
                          : activeModel.taskType,
                    })
                  }
                  className="rounded accent-indigo-600"
                />
              </label>

              <input
                type="url"
                value={activeModel.endpointUrl}
                onChange={(e) => updateActiveModel({ endpointUrl: e.target.value })}
                placeholder="Endpoint URL (e.g. http://localhost:8000/v1/chat/completions)"
                className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 font-mono text-[11px]"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={activeModel.modelName}
                  onChange={(e) => updateActiveModel({ modelName: e.target.value })}
                  placeholder="Model ID (optional)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 font-mono text-[11px]"
                />
                <input
                  type="password"
                  value={activeModel.bearerToken}
                  onChange={(e) => updateActiveModel({ bearerToken: e.target.value })}
                  placeholder="Bearer token (optional)"
                  className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#09090B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 font-mono text-[11px]"
                />
              </div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-zinc-400">
                <span>Leave URL empty to use local workspace helper.</span>
                <button
                  type="button"
                  onClick={() => setShowConfig(false)}
                  className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Messages List */}
          <div className="relative flex-1 overflow-y-auto p-3.5 space-y-3">
            {isChatDraggingImage && activeModel.supportsImageUpload && (
              <div className="sticky top-0 z-10 rounded-xl border-2 border-dashed border-indigo-500 bg-indigo-50/95 dark:bg-indigo-950/90 px-4 py-3 text-center text-xs font-medium text-indigo-700 dark:text-indigo-200">
                Drop image(s) to attach to {activeModel.label}
              </div>
            )}

            {activeMessages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 dark:bg-[#171821] text-slate-800 dark:text-zinc-200 border border-slate-200 dark:border-zinc-800'
                    }`}
                  >
                    {msg.images && msg.images.length > 0 && (
                      <div
                        className={`grid gap-1.5 ${
                          msg.images.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                        } ${msg.content ? 'mb-2' : ''}`}
                      >
                        {msg.images.map((img) => (
                          <button
                            key={img.id}
                            type="button"
                            onClick={() => setPreviewImage(img)}
                            className="block rounded-lg overflow-hidden border border-white/20 bg-black/20 focus:outline-none"
                            title={img.name}
                          >
                            <img
                              src={img.dataUrl}
                              alt={img.name}
                              className="w-full max-h-40 object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}

                    {msg.content}

                    {msg.actionHash && msg.actionLabel && (
                      <div className="mt-2 pt-2 border-t border-slate-200 dark:border-zinc-700/80">
                        <button
                          type="button"
                          onClick={() => {
                            onNavigateHash(msg.actionHash!);
                            setIsOpen(false);
                          }}
                          className="text-indigo-600 dark:text-indigo-400 font-medium hover:underline"
                        >
                          {msg.actionLabel} →
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="mt-1 flex items-center gap-2 text-[10px] font-mono text-slate-400 dark:text-zinc-500">
                    <span>{msg.timestamp}</span>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.content)}
                        aria-label="Copy message"
                        className="hover:text-slate-700 dark:hover:text-zinc-300"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {isSending && (
              <div className="text-xs text-slate-400 dark:text-zinc-500 font-mono">
                Waiting for {activeModel.label} response...
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>

          {/* Pending Image Attachments Preview (only rendered when activeModel supports image upload) */}
          {activeModel.supportsImageUpload && pendingImages.length > 0 && (
            <div className="px-3 py-2 border-t border-slate-200 dark:border-zinc-800/80 bg-slate-50 dark:bg-[#0C0D12] flex items-center gap-2 overflow-x-auto">
              {pendingImages.map((img) => (
                <div
                  key={img.id}
                  className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-300 dark:border-zinc-700 shrink-0 group"
                >
                  <img
                    src={img.dataUrl}
                    alt={img.name}
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setPendingImages((prev) => prev.filter((item) => item.id !== img.id))
                    }
                    aria-label={`Remove ${img.name}`}
                    className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/75 text-white flex items-center justify-center hover:bg-rose-600"
                  >
                    <X className="w-2.5 h-2.5" />
                  </button>
                </div>
              ))}
              <span className="text-[10px] font-mono text-slate-400 dark:text-zinc-500 whitespace-nowrap">
                {pendingImages.length}/{MAX_IMAGES_PER_MESSAGE} attached
              </span>
            </div>
          )}

          {/* Quick Prompt Bar */}
          <div className="px-3 py-2 border-t border-slate-200 dark:border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto bg-slate-50/50 dark:bg-[#0B0C10]">
            {[
              'Active batches',
              'Pending DPPs',
              'Saved notes',
              'Connect model',
            ].map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void sendMessage(chip, [])}
                className="px-2.5 py-1 text-[11px] font-medium rounded-md border border-slate-200 dark:border-zinc-800 bg-white dark:bg-[#14151D] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/50 hover:text-indigo-600 dark:hover:text-indigo-400 whitespace-nowrap shrink-0"
              >
                {chip}
              </button>
            ))}
          </div>

          {/* Composer Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 border-t border-slate-200 dark:border-zinc-800/90 flex items-center gap-2 bg-white dark:bg-[#09090B]"
          >
            {activeModel.supportsImageUpload && (
              <>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      void handleAttachImageFiles(Array.from(e.target.files));
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  disabled={pendingImages.length >= MAX_IMAGES_PER_MESSAGE || isSending}
                  title="Upload image (or paste/drop screenshot)"
                  aria-label="Upload image"
                  className="p-2 rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-50 dark:bg-[#13141B] text-slate-600 dark:text-zinc-300 hover:border-indigo-500/60 hover:text-indigo-500 disabled:opacity-45 transition-colors shrink-0"
                >
                  <ImagePlus className="w-4 h-4" />
                </button>
              </>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={(e) => {
                if (!activeModel.supportsImageUpload) return;
                const items = Array.from(e.clipboardData?.items || []);
                const imageFiles = items
                  .filter((it) => it.type.startsWith('image/'))
                  .map((it) => it.getAsFile())
                  .filter((f): f is File => Boolean(f));
                if (imageFiles.length > 0) {
                  e.preventDefault();
                  void handleAttachImageFiles(imageFiles);
                }
              }}
              placeholder={
                activeModel.supportsImageUpload
                  ? `Message ${activeModel.label} or upload an image...`
                  : `Message ${activeModel.label}...`
              }
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-slate-50 dark:bg-[#13141B] border border-slate-200 dark:border-zinc-800 text-slate-900 dark:text-zinc-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
            />
            <button
              type="submit"
              disabled={
                (!input.trim() &&
                  (!activeModel.supportsImageUpload || pendingImages.length === 0)) ||
                isSending
              }
              aria-label="Send message"
              className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-45 text-white transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </section>
      )}

      {/* Fullscreen Image Lightbox Preview */}
      {previewImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setPreviewImage(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Attached image preview"
        >
          <div
            className="relative max-w-3xl max-h-[85vh] rounded-xl overflow-hidden border border-zinc-800 bg-[#0F1015] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2 border-b border-zinc-800 flex items-center justify-between gap-3 text-xs text-zinc-300">
              <span className="truncate font-mono">{previewImage.name}</span>
              <button
                type="button"
                onClick={() => setPreviewImage(null)}
                aria-label="Close preview"
                className="p-1 rounded hover:bg-zinc-800 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={previewImage.dataUrl}
              alt={previewImage.name}
              className="max-h-[75vh] w-auto object-contain mx-auto"
            />
          </div>
        </div>
      )}
    </>
  );
}
