import { GoogleGenAI, Schema, Type } from "@google/genai";
import { GeminiResponseSchema, Mood } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

const responseSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    name: { type: Type.STRING, description: "说话人的名字。如果无法识别，请使用'神秘嘉宾'。" },
    title: { type: Type.STRING, description: "职位或身份。如果无法识别，请使用'行业探索者'。" },
    summary: { type: Type.STRING, description: "简短的一句话总结他们的诉求或介绍（15字以内）。" },
    mood: { 
      type: Type.STRING, 
      enum: [
        Mood.Passionate, 
        Mood.Calm, 
        Mood.Humorous, 
        Mood.Professional, 
        Mood.Energetic, 
        Mood.Urgent
      ],
      description: "说话人的情绪基调。" 
    },
    keywords: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: "从内容中提取3-5个关键标签（如：AI、投资、招聘、环保）。"
    }
  },
  required: ["name", "title", "summary", "mood", "keywords"],
};

// Helper to strip Markdown code blocks
function cleanJsonString(text: string): string {
  // Remove ```json ... ``` or just ``` ... ``` wrappers
  return text.replace(/^```json\s*/i, '').replace(/^```\s*/, '').replace(/```\s*$/, '').trim();
}

// Helper: Clean complex mime types (e.g. "audio/webm;codecs=opus") to simple ones ("audio/webm")
// This fixes issues where Gemini rejects the file based on the mime string even if the binary is valid.
function cleanMimeType(mime: string): string {
  if (!mime) return 'audio/webm';
  return mime.split(';')[0].trim();
}

export async function processAudioEntry(base64Audio: string, rawMimeType: string = "audio/webm"): Promise<GeminiResponseSchema> {
  try {
    const modelId = "gemini-2.5-flash"; 
    const cleanMime = cleanMimeType(rawMimeType);

    // console.log(`Sending audio to Gemini... Raw: ${rawMimeType}, Clean: ${cleanMime}`);

    const response = await ai.models.generateContent({
      model: modelId,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime, // Use the cleaned mime type
              data: base64Audio,
            },
          },
          {
            text: `
              请认真听这段在社交活动中的录音。
              1. 提取说话人的【姓名】。
              2. 提取说话人的【职位/身份】。
              3. 总结一句话【核心诉求】（例如：找人、找资源、介绍业务）。
              4. 分析说话人的语气情感（Mood）。
              5. 提取 3-5 个内容【关键词/标签】，用于生成词云。
              
              如果录音不清晰或缺少信息，请根据上下文合理推断，或使用默认值（如“神秘嘉宾”）。
              必须返回纯 JSON 数据，不要包含 Markdown 格式。
            `,
          },
        ],
      },
      config: {
        responseMimeType: "application/json",
        responseSchema: responseSchema,
        temperature: 0.4,
      },
    });

    if (response.text) {
      let cleanText = cleanJsonString(response.text);
      let data: GeminiResponseSchema;
      
      try {
        data = JSON.parse(cleanText) as GeminiResponseSchema;
      } catch (parseError) {
        console.error("JSON Parse Error:", parseError, "Raw Text:", response.text);
        throw new Error("模型返回的数据格式无法解析");
      }

      // Safety check to ensure fields are populated
      if (!data.name) data.name = "神秘嘉宾";
      if (!data.title) data.title = "观众";
      if (!data.keywords) data.keywords = ["嘉宾"];
      return data;
    }
    throw new Error("Gemini 返回为空");

  } catch (error) {
    console.error("Gemini 处理错误:", error);
    throw error; // Let the UI handle the specific error message
  }
}