import { GoogleGenAI } from "@google/genai";
import { Soldier, Squad, Team, RadioMessage } from "../types";

let ai: GoogleGenAI | null = null;

// Initialize safe access to env
const getApiKey = () => {
  try {
    return process.env.API_KEY;
  } catch (e) {
    return undefined;
  }
};

const apiKey = getApiKey();
if (apiKey) {
  ai = new GoogleGenAI({ apiKey });
}

export const generateRadioChatter = async (
  squad: Squad,
  situation: 'UNDER_FIRE' | 'MOVING' | 'IDLE' | 'ENEMY_SPOTTED' | 'MAN_DOWN' | 'WINNING',
  location?: string
): Promise<string> => {
  if (!ai) return getDefaultMessage(situation);

  const prompt = `
    Context: Battlefield 4 style commander mode game. Top down tactical shooter.
    Character: A generic soldier in Squad ${squad.id} (${squad.team} Team).
    Tone: Intense, military, brief, radio filter.
    Situation: ${situation}.
    Location: ${location || 'Sector ' + Math.floor(Math.random() * 9)}.
    
    Generate a SINGLE short sentence of radio chatter (max 10 words). No quotes.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    
    return response.text.trim() || getDefaultMessage(situation);
  } catch (error) {
    console.error("Gemini API Error:", error);
    return getDefaultMessage(situation);
  }
};

export const generateSquadReport = async (squad: Squad, soldiers: Soldier[], enemiesCount: number): Promise<string> => {
  if (!ai) return `Squad ${squad.id} Status: ${soldiers.filter(s => s.hp > 0).length} active. Engaging enemies.`;

  const activeCount = soldiers.filter(s => s.hp > 0).length;
  const avgHp = soldiers.reduce((acc, s) => acc + s.hp, 0) / (soldiers.length || 1);
  
  const prompt = `
    Role: Battlefield Commander AI Assistant.
    Task: Provide a tactical SITREP for Squad ${squad.id}.
    Data:
    - Team: ${squad.team}
    - Active Units: ${activeCount}/${soldiers.length}
    - Average Hull Integrity: ${Math.floor(avgHp)}%
    - Known Hostiles in Sector: ${enemiesCount}
    - Current Order: ${squad.type}
    
    Output a 2-sentence tactical analysis text block. Use military formatting.
  `;

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: prompt,
    });
    return response.text.trim();
  } catch (error) {
    return `Link Failure. Unable to retrieve advanced telemetry for Squad ${squad.id}.`;
  }
};

const getDefaultMessage = (situation: string): string => {
  switch (situation) {
    case 'UNDER_FIRE': return "Taking fire! Need cover!";
    case 'MOVING': return "Moving to position.";
    case 'ENEMY_SPOTTED': return "Contact front!";
    case 'MAN_DOWN': return "Man down! Requesting backup!";
    case 'WINNING': return "Target neutralized. Pushing forward.";
    default: return "Radio check.";
  }
};