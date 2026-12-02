import "dotenv/config";
import OpenAI from "openai";

const client = new OpenAI();
const MODEL = process.env.MODELO || "fast";

const response = await client.chat.completions.create({
  model: MODEL,
  max_completion_tokens: 10,
  messages: [
    {
      role: "user",
      content: "Explica qué es un LLM en tres párrafos" 
    }]
});

const election = response.choices[0];
console.log(election.message?.content || "(respuesta vacía)");

console.log(`\n[fin] ${election.finish_reason}`);
console.log(`\n[tokens] entrada=${response.usage?.prompt_tokens} salida=${response.usage?.completion_tokens}`);