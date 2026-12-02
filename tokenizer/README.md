# Tokenizador BPE

Tokenizador BPE hecho a mano en TypeScript. Aprende las fusiones de `corpus.txt`
(artículos de Wikipedia en español), codifica y decodifica texto y se compara con
`o200k_base`, el tokenizador de los modelos recientes de OpenAI.

## Cómo ejecutarlo

Necesitas Node.js y pnpm 12.21.

```bash
pnpm install
pnpm start
```

El script imprime, en orden:

1. El pre-troceo de "El gato duerme."
2. Las 8 fusiones aprendidas con la frase de clase y cuántos tokens quedan.
3. Un texto nuevo codificado con el corpus (500 fusiones) y la prueba de que `decode` devuelve el original.
4. Lo que pasa con un emoji.
5. La tabla de tokens en español e inglés contra `o200k_base`.
6. Cómo se trocea un número largo y un emoji en cada tokenizador (lo uso en `analisis.md`).
