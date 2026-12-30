/// <reference types="vite/client" />
// Generado con node tools/help-images.mjs tras compilar el panel.
import lienzo from './lienzo.webp?inline';
import ahorro from './ahorro.webp?inline';
import biblioteca from './biblioteca.webp?inline';
import pedido from './pedido.webp?inline';
import comentarios from './comentarios.webp?inline';
import comparar from './comparar.webp?inline';
import nuevo from './nuevo.webp?inline';

export const HELP_SCREEN = {"width":960,"height":800};
export const HELP_TARGETS = {
  write: [lienzo, 393, 752, 218, 36],
  comment: [lienzo, 14, 90, 28, 28],
  style: [lienzo, 14, 122, 28, 28],
  library: [lienzo, 12, 666, 32, 32],
  play: [lienzo, 538, 129, 28, 28],
  actions: [lienzo, 602, 129, 28, 28],
  review: [lienzo, 570, 129, 28, 28],
  saving: [ahorro, 472, 233, 432, 196],
  direct: [ahorro, 472, 144, 432, 42],
  pin: [biblioteca, 348, 431, 66, 28],
  intent: [pedido, 295, 748, 77, 28],
  batch: [comentarios, 478, 26, 117, 28],
  compare: [comparar, 140, 275, 758, 251],
  arrange: [nuevo, 260, 227, 242, 36],
} as const;
