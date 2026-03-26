
import { GoogleGenAI } from "@google/genai";
import { SYSTEM_INSTRUCTIONS } from "../constants";
import { TutorMode, Message } from "../types";

const ai = new GoogleGenAI({ apiKey: process.env.API_KEY || '' });

export const getGeminiResponse = async (
  prompt: string,
  mode: TutorMode,
  history: Message[],
  currentDay?: number,
  dayGoal?: string
) => {
  let systemInstruction = "";
  
  if (mode === TutorMode.CONVERSATION) systemInstruction = SYSTEM_INSTRUCTIONS.CONVERSATION;
  else if (mode === TutorMode.IELTS) systemInstruction = SYSTEM_INSTRUCTIONS.IELTS;
  else {
    systemInstruction = `${SYSTEM_INSTRUCTIONS.TUTOR_30_DAYS}\n\nROADMAP DAY ${currentDay}. GOAL: ${dayGoal}.`;
  }

  // Strategic instruction for habit adaptation
  systemInstruction += `\n\nCRITICAL ADAPTATION RULE: Analyze the user's past messages in the history. 
- If they repeat grammar mistakes, gently correct them. 
- If they sound bored, change the topic. 
- If they use advanced words correctly, praise them. 
Always respond in English to keep the user immersed. Be a supportive mentor.`;

  const contents = history.map(msg => ({
    role: msg.role === 'user' ? 'user' : 'model',
    parts: [{ text: msg.content }]
  }));

  contents.push({
    role: 'user',
    parts: [{ text: prompt }]
  });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-pro-preview',
      contents: contents,
      config: {
        systemInstruction: systemInstruction,
        temperature: 0.9, // Higher temperature for more natural, varied speech
      },
    });

    return response.text || "I'm sorry, my connection flickered. Could you say that again?";
  } catch (error) {
    console.error("Gemini API Error:", error);
    return "Oops! I seem to be having a bit of trouble hearing you clearly. Can we try that again?";
  }
};
