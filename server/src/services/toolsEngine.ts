import { callLLMJson } from './llmProvider.js';
import { splitSentencesWithOffsets } from './textEngine.js';

export async function summarizeText(text: string, mode: 'bullets' | 'paragraph' | 'tldr' = 'bullets') {
  const clean = text.trim();
  const llm = await callLLMJson<{ summary: string; bullets: string[] }>(
    `Summarize the text cleanly in mode="${mode}". Return JSON {"summary": "...", "bullets": string[]}.`,
    clean
  );
  if (llm && (llm.summary || llm.bullets?.length)) {
    return llm;
  }

  const sents = splitSentencesWithOffsets(clean);
  if (sents.length === 0) return { summary: '', bullets: [] };
  const selected = sents.filter((_, idx) => idx === 0 || idx === sents.length - 1 || idx % 2 === 0).slice(0, 4);
  const bullets = selected.map((s) => s.text);
  const summary = mode === 'tldr' ? selected[0].text : bullets.join(' ');
  return { summary, bullets };
}

const PHRASEBOOK: Record<string, Record<string, string>> = {
  es: { hello: 'hola', world: 'mundo', technology: 'tecnología', artificial: 'artificial', intelligence: 'inteligencia', businesses: 'empresas', productivity: 'productividad', success: 'éxito', thanks: 'gracias', friend: 'amigo', water: 'agua', book: 'libro', study: 'estudio' },
  fr: { hello: 'bonjour', world: 'monde', technology: 'technologie', artificial: 'artificielle', intelligence: 'intelligence', businesses: 'entreprises', productivity: 'productivité', success: 'succès', thanks: 'merci', friend: 'ami', water: 'eau', book: 'livre', study: 'étude' },
  de: { hello: 'hallo', world: 'Welt', technology: 'Technologie', artificial: 'künstliche', intelligence: 'Intelligenz', businesses: 'Unternehmen', productivity: 'Produktivität', success: 'Erfolg', thanks: 'danke', friend: 'Freund', water: 'Wasser', book: 'Buch', study: 'Studium' },
  pt: { hello: 'olá', world: 'mundo', technology: 'tecnologia', artificial: 'artificial', intelligence: 'inteligência', businesses: 'empresas', productivity: 'produtividade', success: 'sucesso', thanks: 'obrigado', friend: 'amigo', water: 'água', book: 'livro', study: 'estudo' },
  hi: { hello: 'नमस्ते', world: 'दुनिया', technology: 'प्रौद्योगिकी', artificial: 'कृत्रिम', intelligence: 'बुद्धिमत्ता', thanks: 'धन्यवाद', friend: 'दोस्त', water: 'पानी', book: 'किताब' },
};

export async function translateText(text: string, sourceLang: string, targetLang: string) {
  const clean = text.trim();
  const llm = await callLLMJson<{ translated_text: string; detected_source?: string }>(
    `Translate the user's text accurately and naturally from "${sourceLang}" to "${targetLang}". Preserve formatting and tone. Return JSON {"translated_text": "...", "detected_source": "..."}.`,
    clean
  );
  if (llm?.translated_text?.trim()) {
    return {
      translated_text: llm.translated_text.trim(),
      source_lang: llm.detected_source || sourceLang,
      target_lang: targetLang,
      engine: 'llm',
    };
  }

  // Fallback dictionary-assisted offline translator with transparent notice
  const tgtCode = targetLang.toLowerCase().slice(0, 2);
  const dict = PHRASEBOOK[tgtCode];
  if (dict) {
    let translated = clean;
    for (const [enWord, trWord] of Object.entries(dict)) {
      translated = translated.replace(new RegExp(`\\b${enWord}\\b`, 'gi'), trWord);
    }
    return {
      translated_text:
        translated !== clean
          ? translated
          : `[${targetLang.toUpperCase()} Offline Preview — configure GEMINI_API_KEY or OPENAI_API_KEY in server/.env for full neural translation]\n\n${clean}`,
      source_lang: sourceLang,
      target_lang: targetLang,
      engine: 'offline-dictionary',
    };
  }

  return {
    translated_text: `[${targetLang.toUpperCase()} Translation Preview — configure GEMINI_API_KEY or OPENAI_API_KEY in server/.env for full neural translation]\n\n${clean}`,
    source_lang: sourceLang,
    target_lang: targetLang,
    engine: 'offline-preview',
  };
}

