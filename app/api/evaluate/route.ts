import { NextRequest } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

// Initialize inside or check for API Key to avoid default credentials crash
const getApiKey = () => process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;

export async function POST(req: NextRequest) {
  try {
    const { images } = await req.json();

    if (!images || !Array.isArray(images) || images.length === 0) {
      return new Response("No images provided", { status: 400 });
    }

    const apiKey = getApiKey();
    if (!apiKey) {
      return new Response("API Key is missing. Please create a .env.local file with GEMINI_API_KEY", { status: 400 });
    }

    const ai = new GoogleGenAI({ apiKey });

    const encoder = new TextEncoder();
    
    const stream = new ReadableStream({
      async start(controller) {
        const sendUpdate = (data: any) => {
          controller.enqueue(encoder.encode(JSON.stringify(data) + "\n"));
        };

        try {
          sendUpdate({ layer: 1 });
          
          // Format standard images for Gemini
          const inlineDataParts = images.map((img: any) => ({
            inlineData: {
              data: img.base64,
              mimeType: img.mimeType,
            }
          }));

          // Layer 1: OCR and Deep Visual Analysis
          const layer1Prompt = `
              You are an expert Answer Sheet Evaluator grading a paper visually.
              1. Transcribe the exact text from the provided images perfectly.
              2. Provide precise 'markings' for the paper (corrections, spelling errors, suggestions, or feedback).
              CRITICAL SPATIAL INSTRUCTION: For each marking, you MUST find the EXACT spatial location of the word or phrase on the image. 
              Return the bounding coordinates as separate integers: yMin, xMin, yMax, xMax scaled to 1000 (e.g. yMin=0, xMin=0, yMax=10, xMax=10). 
              DO NOT GUESS. The boundary must perfectly surround the misspelled word or the specific text area needing feedback.
              Evaluate your certainty in finding the exact word and provide a confidenceScore (0-10).
              Respond strictly in JSON format matching the schema.
            `;
          
          const layer1Response = await ai.models.generateContent({
            model: "gemini-pro-latest",
            contents: [...inlineDataParts, layer1Prompt],
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  ocrText: { type: Type.STRING },
                  markings: {
                    type: Type.ARRAY,
                    description: "Array of all markings across all pages",
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        pageIndex: { type: Type.INTEGER, description: "0 for first page, 1 for second, etc." },
                        type: { type: Type.STRING, description: "e.g., 'spelling', 'grammar', 'suggestion', 'praise'" },
                        originalText: { type: Type.STRING },
                        comment: { type: Type.STRING, description: "Teacher's red pen note" },
                        confidenceScore: { type: Type.INTEGER, description: "1-10 confidence level in the bounding box accuracy" },
                        yMin: { type: Type.INTEGER, description: "Top edge (0-1000)" },
                        xMin: { type: Type.INTEGER, description: "Left edge (0-1000)" },
                        yMax: { type: Type.INTEGER, description: "Bottom edge (0-1000)" },
                        xMax: { type: Type.INTEGER, description: "Right edge (0-1000)" }
                      }
                    }
                  }
                }
              }
            }
          });

          const layer1Data = JSON.parse(layer1Response.text || "{}");
          const ocrText = layer1Data.ocrText || "";
          
          // Send markings early
          sendUpdate({ markings: layer1Data.markings || [] });

          // Layer 2: Web Research
          sendUpdate({ layer: 2 });
          
          let researchFindings = "No research conducted. The answer did not require fact-checking.";
          if (ocrText.length > 20) {
            const layer2Prompt = `
Conduct a brief web research based on the following transcribed answer from a student.
Validate the facts mentioned. Return a short summary of the findings (max 3 sentences).
Answer: ${ocrText}
            `;
            const layer2Response = await ai.models.generateContent({
              model: "gemini-pro-latest",
              contents: layer2Prompt,
              config: {
                // @google/genai syntax for Google Search Tool
                tools: [{ googleSearch: {} }]
              }
            });
            researchFindings = layer2Response.text || "No clear findings.";
          }

          // Layer 3: Evaluation
          sendUpdate({ layer: 3 });
          
          const layer3Prompt = `
You are an expert human evaluator grading an answer sheet.
Student's transcribed answer:
"""
${ocrText}
"""

Fact-checking web research result:
"""
${researchFindings}
"""

Evaluate the student's answer based on correctness, clarity, and the web research.
Provide a final score out of 10 and a concise, constructive feedback paragraph.
Respond strictly in JSON format matching the schema.
          `;

          const layer3Response = await ai.models.generateContent({
            model: "gemini-pro-latest",
            contents: layer3Prompt,
            config: {
              responseMimeType: "application/json",
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  finalScore: { type: Type.NUMBER },
                  feedback: { type: Type.STRING }
                }
              }
            }
          });

          const layer3Data = JSON.parse(layer3Response.text || "{}");

          // Send final result
          sendUpdate({
            layer: 4, // finished
            finalResult: {
              ocrText,
              researchFindings,
              finalScore: layer3Data.finalScore || 0,
              maxScore: 10,
              feedback: layer3Data.feedback || "Unable to generate feedback."
            }
          });

          controller.close();
        } catch (error) {
          console.error("Evaluation pipeline error:", error);
          sendUpdate({ error: "Failed during AI evaluation." });
          controller.close();
        }
      }
    });

    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson",
        "Cache-Control": "no-cache"
      }
    });

  } catch (err) {
    console.error("API Route error:", err);
    return new Response("Internal Server Error", { status: 500 });
  }
}
