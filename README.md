# Mi Nutrición

App personal de nutrición y entrenamiento (PWA) para iPhone. Uso personal, no comercial.

- Especificación: carpeta `02_ESPECIFICACION` del proyecto (no incluida en este repositorio).
- Los datos personales se guardan **solo en el dispositivo** (IndexedDB). Este repositorio contiene únicamente el código.

## Desarrollo

```bash
npm install
npm run dev      # servidor local
npm test         # pruebas
npm run build    # versión de producción en dist/
```

Cada cambio en la rama `main` se publica automáticamente en GitHub Pages (`.github/workflows/deploy.yml`).
