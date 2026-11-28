<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# VidCloud Study

A local-first educational batch, video, notes, quiz, and workspace manager.

## Integrated AI features

- Model-agnostic study chatbot with separate text, vision, code, and custom model profiles
- Workspace Helper with local answers for active batches, pending DPPs, bookmarks, and timestamped notes
- User-configurable OpenAI-style chat endpoints and bearer-token authentication
- Multimodal text-and-image message payloads for vision-capable endpoints
- Per-model chat histories, model switching, reset/clear controls, and connector settings
- Custom chatbot handler support through the `onSendMessage` component prop
- Gemini-backed DPP quiz generation with multiple-choice questions and explanations

The chatbot's external model endpoints are user-configured. DPP quiz generation uses the server-side Gemini API.

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set `GEMINI_API_KEY` in `.env.local` for DPP quiz generation.
3. Run the app:
   `npm run dev`
