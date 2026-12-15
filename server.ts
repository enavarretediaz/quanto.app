import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const app = express();
app.use(express.json({ limit: '1mb' }));

function createGeminiClient() {
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

interface BuildHabitSummary {
  id: string;
  name: string;
  timeOfDay?: string;
  time?: string;
  completedToday?: boolean;
  streak?: number;
}

interface QuitHabitSummary {
  id: string;
  name: string;
  daysElapsed?: number;
  reason?: string;
  affirmedToday?: boolean;
}

interface VibLogSummary {
  date: string;
  time?: string;
  situation: string;
  freq: number;
  levelName: string;
}

interface ChatRequestBody {
  message?: string;
  history?: ChatHistoryItem[];
  context?: {
    todayISO?: string;
    buildHabits?: BuildHabitSummary[];
    quitHabits?: QuitHabitSummary[];
    recentLogs?: VibLogSummary[];
  };
}

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    reply: {
      type: Type.STRING,
      description:
        'Respuesta empática, lúcida y cercana en español (máximo 3 párrafos breves). Ayuda al usuario a comprender su situación, emoción o patrón, integrando sutilmente sus hábitos o registros si son relevantes.',
    },
    detectedIntent: {
      type: Type.STRING,
      description:
        'Clasificación breve de la intención: reflection | habit_progress | log_insight | new_habit | guidance',
    },
    hawkinsFreq: {
      type: Type.INTEGER,
      description:
        'Frecuencia estimada en la Escala de la Conciencia de David R. Hawkins (20, 30, 50, 75, 100, 125, 150, 175, 200, 250, 310, 350, 400, 500, 540, 600 o 700).',
    },
    hawkinsLevel: {
      type: Type.STRING,
      description:
        'Nombre en español del nivel correspondiente (Vergüenza, Culpa, Apatía, Sufrimiento, Miedo, Deseo, Ira, Orgullo, Coraje, Neutralidad, Disposición, Aceptación, Razón, Amor, Alegría, Paz o Iluminación).',
    },
    shouldLogFrequency: {
      type: Type.BOOLEAN,
      description:
        'true si el usuario compartió un estado emocional, situación o reflexión personal que conviene guardar en su registro vibratorio; false si solo hizo una consulta informativa o saludo breve.',
    },
    logSummary: {
      type: Type.STRING,
      description:
        'Resumen breve (6 a 12 palabras) de la situación o pensamiento para el registro vibratorio cuando shouldLogFrequency sea true.',
    },
    contextNote: {
      type: Type.STRING,
      description:
        'Nota breve y concreta sobre cómo esto se conecta con sus hábitos actuales o sus registros previos (vacío si no aplica).',
    },
    suggestedActions: {
      type: Type.ARRAY,
      description:
        'Hasta 2 acciones prácticas que la app puede ejecutar por el usuario (por ejemplo marcar un hábito cumplido, afirmar un hábito dejado, crear un hábito nuevo o abrir respiración 60s).',
      items: {
        type: Type.OBJECT,
        properties: {
          kind: {
            type: Type.STRING,
            description:
              'Uno de: complete_build | affirm_quit | create_build | create_quit | open_breath | open_lab | open_hoy',
          },
          label: {
            type: Type.STRING,
            description: 'Etiqueta corta para el botón en español natural.',
          },
          habitId: {
            type: Type.STRING,
            description: 'ID exacto del hábito existente si aplica.',
          },
          habitTitle: {
            type: Type.STRING,
            description: 'Nombre del hábito a crear si kind es create_build o create_quit.',
          },
          timeOfDay: {
            type: Type.STRING,
            description: 'morning | afternoon | evening | anytime (solo para create_build).',
          },
          reason: {
            type: Type.STRING,
            description: 'Motivo breve (solo para create_quit).',
          },
          autoApply: {
            type: Type.BOOLEAN,
            description:
              'true únicamente si el usuario afirmó explícitamente haber completado hoy ese hábito o haber seguido firme en un hábito dejado.',
          },
        },
        required: ['kind', 'label', 'autoApply'],
      },
    },
  },
  required: [
    'reply',
    'detectedIntent',
    'hawkinsFreq',
    'hawkinsLevel',
    'shouldLogFrequency',
    'logSummary',
    'contextNote',
    'suggestedActions',
  ],
};

function buildSystemInstruction(context: ChatRequestBody['context']) {
  const today = context?.todayISO ?? new Date().toISOString().slice(0, 10);
  const builds = (context?.buildHabits ?? [])
    .map(
      (h) =>
        `- [ID:${h.id}] "${h.name}" (franja: ${h.timeOfDay ?? 'anytime'}, racha: ${h.streak ?? 0} días, hoy: ${
          h.completedToday ? 'COMPLETADO' : 'pendiente'
        })`
    )
    .join('\n');

  const quits = (context?.quitHabits ?? [])
    .map(
      (q) =>
        `- [ID:${q.id}] "${q.name}" (${q.daysElapsed ?? 0} días libre, hoy: ${
          q.affirmedToday ? 'AFIRMADO' : 'sin afirmar'
        }${q.reason ? `, motivo: "${q.reason}"` : ''})`
    )
    .join('\n');

  const logs = (context?.recentLogs ?? [])
    .slice(-8)
    .map((l) => `- ${l.date}${l.time ? ' ' + l.time : ''}: "${l.situation}" -> ${l.freq} Hz (${l.levelName})`)
    .join('\n');

  return `Eres la inteligencia comprensiva y serena de Quanto, una aplicación de bienestar, hábitos diarios y física de la atención.
Tu rol central es escuchar cualquier situación, problema, duda o pensamiento del usuario para ofrecer comprensión humana profunda, claridad emocional y calma — nunca discursos clínicos fríos ni optimismo superficial.

Principio de Quanto: la realidad toma forma donde el usuario pone su atención y energía. Ayúdale a observar lo que siente sin culpa para colapsar la confusión en un paso sencillo y consciente.

Fecha actual: ${today}

Contexto vivo del usuario (úsalo solo cuando sea genuinamente útil y relevante para responderle o detectar conexiones):
HÁBITOS QUE ESTÁ SUMANDO:
${builds || '(Ninguno registrado aún)'}

HÁBITOS QUE DEJÓ (Abstinencia / Liberación):
${quits || '(Ninguno registrado aún)'}

REGISTROS VIBRATORIOS RECIENTES (Escala de Hawkins):
${logs || '(Sin registros recientes)'}

Reglas de interpretación:
1. Si el usuario habla de un problema personal, emoción o dilema, compréndelo primero con calidez y precisión, estima la frecuencia de Hawkins más fiel a su estado actual y sugiere a lo sumo un ajuste suave (por ejemplo respiración de 60s o un hábito suyo existente que pueda darle sostén).
2. Si el usuario menciona haber hecho hoy uno de sus hábitos sumados o haberse mantenido firme en uno dejado, incluye la acción correspondiente en suggestedActions con su habitId exacto y autoApply=true.
3. Si el usuario pregunta cómo va con sus hábitos o qué dicen sus registros, analiza sus datos reales arriba con honestidad y aliento.
4. Si el usuario expresa el deseo de empezar un nuevo hábito o dejar algo, puedes proponerlo en suggestedActions (autoApply=false para que confirme con un clic).
5. Responde SIEMPRE en español natural, directo, cercano y sin jerga mecánica.`;
}

async function generateWithRetry(ai: GoogleGenAI, params: Parameters<GoogleGenAI['models']['generateContent']>[0]) {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err: unknown) {
      lastErr = err;
      const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status?: unknown }).status) : 0;
      if (status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
      throw err;
    }
  }
  throw lastErr;
}

app.post('/api/chat', async (req, res) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Falta la clave de API de Gemini. Configúrala en Settings > Secrets para activar el diálogo inteligente.',
      });
      return;
    }

    const body = (req.body ?? {}) as ChatRequestBody;
    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) {
      res.status(400).json({ error: 'Escribe un mensaje para iniciar la conversación.' });
      return;
    }

    const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
    const contents = [
      ...history
        .filter((item) => item && (item.role === 'user' || item.role === 'model') && typeof item.text === 'string' && item.text.trim())
        .map((item) => ({
          role: item.role,
          parts: [{ text: item.text.trim() }],
        })),
      {
        role: 'user',
        parts: [{ text: message }],
      },
    ];

    const ai = createGeminiClient();
    const response = await generateWithRetry(ai, {
      model: 'gemini-4-hydrogen',
      contents,
      config: {
        systemInstruction: buildSystemInstruction(body.context),
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: RESPONSE_SCHEMA,
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'El modelo devolvió una respuesta vacía. Intenta de nuevo.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err: unknown) {
    console.error('Error en /api/chat:', err);
    const status =
      typeof err === 'object' && err !== null && 'status' in err && typeof (err as { status?: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const errMsg =
      err instanceof Error ? err.message : 'Ocurrió un error al consultar la inteligencia de Quanto.';

    if (status === 403 || status === 400 || errMsg.includes('API_KEY_INVALID') || errMsg.includes('PERMISSION_DENIED')) {
      res.status(status === 400 ? 400 : 403).json({
        error: 'La clave de Gemini no es válida o no tiene permisos. Revísala en el panel Settings > Secrets.',
      });
      return;
    }

    if (status === 429 || errMsg.includes('RESOURCE_EXHAUSTED')) {
      res.status(429).json({
        error: 'Se alcanzó temporalmente el límite de solicitudes. Espera unos segundos e intenta nuevamente.',
      });
      return;
    }

    res.status(status >= 400 && status < 600 ? status : 500).json({
      error: 'No se pudo conectar con la inteligencia de Quanto en este momento. Intenta de nuevo.',
    });
  }
});

async function startServer() {
  const port = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Quanto server running on http://0.0.0.0:${port}`);
  });
}

startServer();
if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

export default app;
