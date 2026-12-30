import { BookOpen, ClipboardCheck, Images, MessageSquare, MousePointer2, Sparkles } from "lucide-react";
import type { HELP_TARGETS } from "./help/screens";

export const SAVING_SUGGESTION =
  "Con «Ahorrar tokens» y la revisión «Equilibrada» puedes gastar menos y seguir revisando el diseño y los botones.";

export interface GuideItem {
  title: string;
  text: string;
  target: keyof typeof HELP_TARGETS;
  location: string;
  keywords?: string;
}

interface HelpTopic {
  id: string;
  title: string;
  subtitle: string;
  icon: typeof BookOpen;
  items: GuideItem[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: "start", title: "Primeros pasos", subtitle: "Qué añade a Codex", icon: BookOpen,
    items: [
      {
        title: "¿Qué aporta Riquex a Codex?",
        target: "compare", location: "Dos versiones",
        text: "Pide un diseño en el chat. En el lienzo de Riquex puedes comparar versiones lado a lado, probar botones y marcar con un clic qué cambiar. Cada diseño se llama «frame».",
        keywords: "ventajas para qué sirve"
      },
      {
        title: "Crear tu primer diseño",
        target: "write", location: "Abajo, en el centro",
        text: "Pulsa «Escribir a Codex» y pide algo como «Crea una página de inicio con una imagen y un botón para ver proyectos». Envía tu pedido con la flecha."
      },
      {
        title: "Editar o crear otro frame",
        target: "intent", location: "Barra de escritura",
        text: "En «Auto», Codex decide según tu pedido. Abre ese menú para elegir el diseño que quieres editar o pulsa «Crear nuevo frame»."
      }
    ]
  },
  {
    id: "edit", title: "Editar y probar", subtitle: "Cambios y descarga", icon: MousePointer2,
    items: [
      {
        title: "Ajustar un detalle a mano",
        target: "style", location: "Barra izquierda",
        text: "Elige el pincel «Editar formato» y pulsa un elemento. Puedes cambiar el texto, el tamaño de la letra o el color.",
        keywords: "fuente tipografía"
      },
      {
        title: "Probar el diseño",
        target: "play", location: "Encima del diseño",
        text: "En un frame interactivo, pulsa «Probar prototipo». Prueba los botones y cambia entre móvil y computadora. Con Esc vuelves al lienzo.",
        keywords: "teléfono escritorio tablet"
      },
      {
        title: "Duplicar o descargar",
        target: "actions", location: "Tres puntos del frame",
        text: "Abre «Acciones del frame». Elige «Duplicar» para probar otra idea o «Exportar HTML» para descargar una copia que puedas abrir en el navegador."
      },
      {
        title: "Ordenar los diseños",
        target: "arrange", location: "Clic derecho en el fondo",
        text: "Cuando tengas dos o más frames, haz clic derecho en un espacio vacío y elige «Ordenar frames» para verlos juntos."
      }
    ]
  },
  {
    id: "references", title: "Referencias", subtitle: "Usar imágenes y webs", icon: Images,
    items: [
      {
        title: "Mostrar un ejemplo a Codex",
        target: "library", location: "Barra izquierda",
        text: "Pulsa el marcador para abrir la «Biblioteca de referencias». Sube una captura o añade una página web que te guste."
      },
      {
        title: "Usar el ejemplo en tu diseño",
        target: "pin", location: "Debajo del ejemplo",
        text: "Pulsa «Fijar». Al escribir tu pedido, elige «Fiel» para seguir de cerca el ejemplo o «Inspiración» para tomar solo algunas ideas."
      }
    ]
  },
  {
    id: "comments", title: "Comentarios", subtitle: "Señalar y enviar cambios", icon: MessageSquare,
    items: [
      {
        title: "Señalar qué quieres cambiar",
        target: "comment", location: "Barra izquierda",
        text: "Pulsa C o elige «Comentar elemento». Haz clic en la parte del diseño que quieras cambiar y escribe algo como «Haz más grande este título»."
      },
      {
        title: "Enviar los comentarios a Codex",
        target: "batch", location: "Arriba, en Comentarios",
        text: "Abre «Comentarios». Pulsa el avión de papel para enviar uno o «Enviar lote» para pedir todos los cambios juntos."
      }
    ]
  },
  {
    id: "review", title: "Revisión y ahorro", subtitle: "Tokens y modo directo", icon: ClipboardCheck,
    items: [
      {
        title: "Revisar un diseño",
        target: "review", location: "Encima del diseño",
        text: "Pulsa el ojo «Revisar y corregir» para que Codex busque y corrija problemas. Para verlos sin cambiar el diseño, abre los tres puntos, elige «Revisar» y luego «Solo diagnosticar»."
      },
      {
        title: "Reducir el consumo de tokens",
        target: "saving", location: "Ajustes y color",
        text: "En «Ajustes y color», abre «Automatización». " + SAVING_SUGGESTION,
        keywords: "plan gasto créditos revisión automática"
      },
      {
        title: "Recibir el diseño directamente",
        target: "direct", location: "Automatización",
        text: "En «Automatización», activa «Modo directo» para recibir el diseño sin planificación ni revisión automática. Al desactivarlo recuperas tus ajustes anteriores."
      }
    ]
  },
  {
    id: "commands", title: "Impeccable", subtitle: "Comandos de diseño", icon: Sparkles, items: []
  }
];
