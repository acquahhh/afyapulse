/**
 * Try the AI extractor on one sentence (uses AI_PROVIDER from .env.local).
 *   npm run ai:try -- "I have had a headache and my feet are swollen"
 */
import { voiceFactsSchema } from "@/lib/ai/types";
import { getVoiceExtractor } from "@/lib/calls/providers";

const text = process.argv.slice(2).join(" ").trim();
if (!text) {
  console.error('Usage: npm run ai:try -- "what the patient said"');
  process.exit(1);
}
const extractor = getVoiceExtractor();
const raw = await extractor.extract({ transcript: text, languageCode: "en" });
const parsed = voiceFactsSchema.safeParse(raw);
console.log(`Provider: ${extractor.name}`);
console.log(parsed.success ? parsed.data : { invalid: parsed.error.issues });
