# Análisis

Todos los números salen de `pnpm start`, con mi tokenizador entrenado sobre `corpus.txt` con 500 fusiones.

| Párrafo | Mi BPE | o200k_base |
|---------|--------|------------|
| español | 75     | 45         |
| inglés  | 106    | 39         |

## 1. Por qué el párrafo en inglés sale peor

Mi tokenizador solo vio español. Las fusiones que aprendió son las combinaciones que más se repiten en español: " de", " las", " del", " es", "ción"... Cuando le llega inglés casi ninguna de esas piezas encaja y termina partiendo las palabras en letras sueltas o trozos de dos letras:

```
inglés:  T|h|e| d|om|es|t|ic| ca|t| |is| ...
español: El| g|a|to| d|om|é|st|ico| es| una| de| las| ...
```

"the" ni siquiera existe como pieza, sale `t|h|e` cada vez. Por eso el mismo contenido me cuesta 106 tokens en inglés contra 75 en español.

Con un modelo real pasa lo mismo pero al revés. o200k_base se entrenó con mucho más inglés, así que el párrafo en inglés le sale en 39 tokens y el español en 45.

## 2. Cómo trocea un número largo

```
mi BPE:     1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
o200k_base: 123 | 456 | 78
```

El mío lo deja en 8 tokens, un dígito cada uno. En el corpus hay pocos números y los que hay son casi todos años, así que las únicas piezas con números que aprendió son cosas como " 18", " 19", " 200" o "000". Por eso " 1810" sale `" 18"|1|0`: depende de qué números aparecían en el texto, no de cómo funcionan los números.

o200k_base agrupa los dígitos de tres en tres empezando por la izquierda. 12345678 queda `123|456|78`, que no coincide con cómo agrupamos nosotros (12.345.678), y 87654321 queda `876|543|21`.

## 3. Por qué los tokenizadores reales usan bytes

Con el emoji mi tokenizador pierde información:

```
mi BPE:     El gato <unk> duerme
o200k_base: El gato 🐱 duerme
```

Mi vocabulario empieza con los caracteres que había en el corpus. El 🐱 no estaba, así que se convierte en `<unk>` y al decodificar ya no hay forma de saber qué era. Lo mismo pasaría con una letra china, una tilde rara o cualquier símbolo que no apareciera en los artículos. Para que eso no pasara tendría que meter en el vocabulario todos los caracteres de Unicode, que son más de 150.000, antes de hacer ni una fusión.

Si se trabaja sobre bytes el problema desaparece. Cualquier texto en UTF-8 es una secuencia de bytes y solo hay 256 bytes posibles, así que con esos 256 símbolos de partida se puede representar todo y nunca hace falta `<unk>`.
