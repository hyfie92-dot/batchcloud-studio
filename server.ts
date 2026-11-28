import express from 'express';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const app = express();
app.use(express.json());

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

app.post('/api/generate-dpp-quiz', async (req, res) => {
  try {
    const { dppTitle, chapterTitle, subjectName, contentPrompt } = req.body;
    const prompt = `Create a rigorous, high-yield DPP (Daily Practice Problem) quiz with 5 multiple-choice questions for the topic: "${dppTitle || 'Daily Practice Problems'}" (Chapter: "${chapterTitle || 'Chapter'} ", Subject: "${subjectName || 'Subject'}"). ${contentPrompt ? `Additional Source/Context: ${contentPrompt}` : ''}`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction: 'You are an expert academic question bank generator for competitive exams like JEE and NEET. Generate 5 precise multiple-choice questions with 4 options each, correctIndex (0-3), and detailed step-by-step explanations in valid JSON format.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            difficulty: { type: Type.STRING, description: 'Foundation, Moderate, or Advanced' },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  prompt: { type: Type.STRING },
                  options: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Exactly 4 option strings'
                  },
                  correctIndex: { type: Type.INTEGER, description: 'Index of correct option (0, 1, 2, or 3)' },
                  explanation: { type: Type.STRING }
                },
                required: ['prompt', 'options', 'correctIndex', 'explanation']
              }
            }
          },
          required: ['title', 'difficulty', 'questions']
        }
      }
    });

    const text = response.text || '{}';
    const data = JSON.parse(text);
    res.json(data);
  } catch (error: any) {
    console.error('Error generating DPP quiz:', error);
    res.status(500).json({ error: error.message || 'Failed to generate DPP quiz' });
  }
});

async function startServer() {
  const vite = await createViteServer({
    server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' }
  });

  app.use(vite.middlewares);

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
