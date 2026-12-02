import { readFileSync } from "node:fs";
import { getEncoding } from "js-tiktoken";

const PATTERN = / ?[\p{L}\p{N}_]+| ?[^\p{L}\p{N}_\s]+|\s+/gu;
const UNK = "<unk>";

function pretokenize(text: string): string[] {
  return text.match(PATTERN) ?? [];
}

type Tokenizer = {
  merges: [string, string][];
  ranks: Map<string, number>;
  vocab: string[];
  ids: Map<string, number>;
};

type Word = { symbols: string[]; count: number };

function pairKey(a: string, b: string): string {
  return a + "\u0000" + b;
}

function countPairs(words: Iterable<Word>): Map<string, number> {
  const pairs = new Map<string, number>();
  for (const { symbols, count } of words) {
    for (let j = 0; j < symbols.length - 1; j++) {
      const key = pairKey(symbols[j], symbols[j + 1]);
      pairs.set(key, (pairs.get(key) ?? 0) + count);
    }
  }
  return pairs;
}

function mostFrequent(pairs: Map<string, number>): string {
  let best = "";
  let bestCount = 0;
  for (const [key, count] of pairs) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}

function train(corpus: string, numMerges: number): Tokenizer {
  // cada palabra distinta, partida en caracteres, con las veces que aparece
  const words = new Map<string, Word>();
  for (const word of pretokenize(corpus)) {
    const entry = words.get(word);
    if (entry) {
      entry.count++;
    } else {
      words.set(word, { symbols: [...word], count: 1 });
    }
  }

  const chars = [...new Set([...corpus])].sort();
  const merges: [string, string][] = [];

  for (let i = 0; i < numMerges; i++) {
    const pairs = countPairs(words.values());
    if (pairs.size === 0) {
      break;
    }

    const [a, b] = mostFrequent(pairs).split("\u0000");
    merges.push([a, b]);
    for (const entry of words.values()) {
      entry.symbols = applyMerge(entry.symbols, a, b);
    }
  }

  const vocab = [...chars, ...merges.map(([a, b]) => a + b), UNK];
  const ids = new Map(vocab.map((piece, id) => [piece, id]));
  // rank = en qué orden se aprendió cada fusión (más chico = más antigua)
  const ranks = new Map(merges.map(([a, b], rank) => [pairKey(a, b), rank]));
  return { merges, ranks, vocab, ids };
}

function applyMerge(symbols: string[], a: string, b: string): string[] {
  const result: string[] = [];
  let i = 0;
  while (i < symbols.length) {
    if (symbols[i] === a && symbols[i + 1] === b) {
      result.push(a + b);
      i += 2;
    } else {
      result.push(symbols[i]);
      i++;
    }
  }
  return result;
}

// Busca el par vecino que se fusionó primero durante el entrenamiento.
function oldestPair(tok: Tokenizer, symbols: string[]): [string, string] | null {
  let best: [string, string] | null = null;
  let bestRank = Infinity;
  for (let i = 0; i < symbols.length - 1; i++) {
    const rank = tok.ranks.get(pairKey(symbols[i], symbols[i + 1]));
    if (rank !== undefined && rank < bestRank) {
      best = [symbols[i], symbols[i + 1]];
      bestRank = rank;
    }
  }
  return best;
}

// Aplicar siempre la fusión más antigua da lo mismo que recorrer las fusiones
// en orden, pero sin pasar por las que no aparecen en la palabra.
function mergeWord(tok: Tokenizer, word: string): string[] {
  let symbols = [...word];
  let pair = oldestPair(tok, symbols);
  while (pair) {
    symbols = applyMerge(symbols, pair[0], pair[1]);
    pair = oldestPair(tok, symbols);
  }
  return symbols;
}

function tokenize(tok: Tokenizer, text: string): string[] {
  return pretokenize(text).flatMap((word) => mergeWord(tok, word));
}

function encode(tok: Tokenizer, text: string): number[] {
  const unkId = tok.ids.get(UNK)!;
  return tokenize(tok, text).map((piece) => tok.ids.get(piece) ?? unkId);
}

function decode(tok: Tokenizer, ids: number[]): string {
  return ids.map((id) => tok.vocab[id]).join("");
}

// ---- 1. Pre-troceo ----
console.log("== Pre-troceo ==");
console.log(pretokenize("El gato duerme."));

// ---- 2. Entrenamiento con la frase de clase ----
console.log("\n== Entrenamiento (frase de clase, 8 fusiones) ==");
const frase = "la casa, las casas, la cama, las camas, la canción, las canciones";
const mini = train(frase, 8);
mini.merges.forEach(([a, b], i) => {
  console.log(`${i + 1}. "${a}" + "${b}" -> "${a + b}"`);
});
console.log(`\ntokens: ${[...frase].length} caracteres -> ${encode(mini, frase).length} tokens`);
console.log(tokenize(mini, frase).join("|"));

// ---- 3 y 4. Corpus completo: encode / decode ----
const corpus = readFileSync("corpus.txt", "utf-8");
const tok = train(corpus, 500);
console.log(`\n== Corpus: ${corpus.split(/\s+/).length} palabras, vocabulario de ${tok.vocab.length} piezas ==`);

const nuevo = "Mi abuela preparaba un café riquísimo todas las mañanas.";
console.log("\ntexto nuevo:", nuevo);
console.log("piezas:", tokenize(tok, nuevo));
console.log("ids:", encode(tok, nuevo));
console.log("decode == original:", decode(tok, encode(tok, nuevo)) === nuevo);

const conEmoji = "El gato 🐱 duerme";
console.log("\ncon emoji:", decode(tok, encode(tok, conEmoji)));

// ---- 5. Comparación con o200k_base ----
const espanol =
  "El gato doméstico es un mamífero carnívoro de la familia de los félidos. " +
  "Ha convivido con el ser humano durante miles de años y hoy es una de las " +
  "mascotas más populares del mundo.";
const ingles =
  "The domestic cat is a carnivorous mammal of the felid family. " +
  "It has lived alongside humans for thousands of years and today it is one " +
  "of the most popular pets in the world.";

const openai = getEncoding("o200k_base");
console.log("\n== Comparación (500 fusiones vs o200k_base) ==");
console.table([
  { párrafo: "español", "mi BPE": encode(tok, espanol).length, o200k_base: openai.encode(espanol).length },
  { párrafo: "inglés", "mi BPE": encode(tok, ingles).length, o200k_base: openai.encode(ingles).length },
]);

// ---- 6. Números y emojis (para el análisis) ----
function openaiPieces(text: string): string[] {
  return openai.encode(text).map((id) => openai.decode([id]));
}

console.log("\n== Número largo ==");
console.log("mi BPE:    ", tokenize(tok, "12345678").join(" | "));
console.log("o200k_base:", openaiPieces("12345678").join(" | "));

console.log("\n== Emoji ==");
console.log("bytes UTF-8 de 🐱:", Buffer.from("🐱"));
console.log("mi BPE:     ", decode(tok, encode(tok, conEmoji)));
console.log("o200k_base: ", openai.decode(openai.encode(conEmoji)), openai.encode("🐱"));
