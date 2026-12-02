# Mini-app: resumidor

Aplicación de línea de comandos que recibe un texto y devuelve 3 puntos clave usando un modelo
de OpenAI. Muestra también el motivo de fin, el consumo de tokens y avisa si la respuesta se cortó.

## Configurar el .env

Crear un archivo `.env` en esta carpeta (no se sube al repositorio):

```
OPENAI_API_KEY=tu-clave
OPENAI_BASE_URL=https://...   # solo si usas un endpoint distinto al de OpenAI
MODELO=fast                   # fast o smart
MAX_TOKENS=300                # opcional, límite de tokens de salida
```

## Ejecutar

```bash
pnpm install
pnpm start "Texto que quieres resumir"   # texto como argumento
pnpm start < medio.txt                  # texto desde un archivo
pnpm start                               # sin texto: muestra cómo se usa
```

Para provocar el aviso de corte se puede bajar el límite solo para una ejecución:

```bash
MAX_TOKENS=20 pnpm start < medio.txt
```

## Archivos

- `mini-app.ts`: el código.
- `corto.txt`, `medio.txt`, `largo.txt`: textos de prueba corto, medio y largo (de Wikipedia, sin datos personales).
- `analisis.md`: tabla de pruebas y análisis.
- `capturas/`: capturas de la terminal.
