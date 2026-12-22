# Pinball

Pinball de una mesa, jugable en el navegador. Se abre con doble clic en `index.html`
(sin servidor ni build).

## Controles

| Tecla | Acción |
| --- | --- |
| `←` o `Z` | Flipper izquierdo |
| `→` o `/` | Flipper derecho |
| `Espacio` | Plunger (mantener para cargar, soltar para lanzar) |
| `P` | Pausa |
| `S` | Silenciar |
| `Enter` | Reiniciar tras game over |

## Tests

- `npm test`: tests unitarios con `node:test`. No necesita instalar nada.
- `npm run test:e2e`: tests E2E con Playwright (Chromium, abriendo `index.html` por `file://`).

### Preparar los tests E2E (solo desarrollo)

El juego y `npm test` no necesitan dependencias. Los E2E sí:

```
npm install
npx playwright install chromium
```

`npx playwright install chromium` descarga Chromium (~150 MB).
