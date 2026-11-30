# Fuentes de datos

## BEDCA — Base de Datos Española de Composición de Alimentos
- Fuente: **BEDCA** (www.bedca.net), red BEDCA, coordinada y financiada por la AESAN (Agencia Española de Seguridad Alimentaria y Nutrición).
- Archivo: `src/data/bedca.json` (955 alimentos públicos), generado con `npm run importar:bedca` a partir de su servicio de consulta público.
- Uso: **personal y no comercial**, citando la fuente, conforme a las condiciones de uso de BEDCA. AESAN/BEDCA no asume responsabilidad sobre los datos ni sobre su uso posterior.
- Tratamiento: energía convertida de kJ a kcal (÷ 4,184); "carbohidratos" = carbohidratos disponibles (sin fibra), comprobado con la energía declarada; sal = sodio × 2,5.

## Open Food Facts
- Productos consultados por código de barras en tiempo real desde la app.
- © Open Food Facts contributors — base de datos bajo licencia ODbL (https://world.openfoodfacts.org).
