# Montacargas LIFT2

- **Origen:** `Descargas\MODELOS\60-lift.rar` (LIFT2.fbx, Cinema 4D, 2018), aportado por el usuario el 10 dic 2026.
- **Licencia:** SIN VERIFICAR. El archivo no trae licencia ni autor. Confirmar el sitio de descarga y sus términos
  antes de publicar el sistema fuera del Grupo.
- **Conversión:** FBX → GLB con three.js (FBXLoader + GLTFExporter), en metros y con el origen de `ForkliftModel`
  (eje delantero en z = 0,55; horquillas hacia +z). Sin las ruedas del modelo (se usan las de la maqueta, que ruedan y
  doblan). Colores originales en el color por vértice; la paleta se aplica en `src/scene/polyfork.tsx`.

| Archivo | Contenido | Triángulos |
|---|---|---|
| `lift2-body.glb` | chasis, contrapeso, techo, mástil, asiento y volante | 2.210 |
| `lift2-lift.glb` | carro: horquillas y respaldo (sube con `liftRef`) | 672 |
