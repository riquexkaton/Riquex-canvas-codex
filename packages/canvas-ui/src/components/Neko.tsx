import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { useReducedMotion } from "motion/react";
import { dismissCue, type NekoCue } from "../hooks/useNekoFeedback";
import { useCanvasStore } from "../store/canvasStore";
import "./neko.css";

const remarks = [
  "Otro botón que dice «Más». El misterio vende.",
  "Si todo es urgente, ya podemos ir con calma.",
  "El gris sobre gris queda precioso. Supongo. No lo veo.",
  "Otra ventana de bienvenida. Yo ya me iba.",
  "El usuario leerá las instrucciones. Claro que sí.",
  "Tres clics para cancelar. Qué fácil fue suscribirse.",
  "Si hay que explicar el icono, quizá era una palabra.",
  "Nada dice «confía en mí» como un botón que se mueve.",
  "El menú está en algún sitio. Me gustan las búsquedas del tesoro.",
  "«Algo salió mal». Gracias por tanta precisión.",
  "El carrusel ya pasó lo que quería leer. Otra vez.",
  "Guardemos el borrador antes de que lo haga el destino.",
  "Un botón de 12 píxeles. Hoy toca practicar puntería.",
  "El contraste está en modo incógnito.",
  "Primero el permiso de notificaciones. Luego ya vemos qué hace la app.",
  "La barra lleva cinco minutos al 99 %. Admiro su optimismo.",
  "Pulsé «Atrás». Al parecer, quería volver al inicio de los tiempos.",
  "El formulario olvidó mis datos. Yo también, a estas alturas.",
  "El asterisco era obligatorio. La leyenda, opcional.",
  "«Solo un paso más». Llevamos tres de esos.",
  "Acepta mi contraseña. Lo que no acepta es que la pegue.",
  "El calendario empieza en 2026. Nací en 1984. Nos vemos luego.",
  "La etiqueta desapareció al escribir. ¿Qué iba aquí?",
  "Me pide el país después del teléfono. Qué giro de trama.",
  "El código caducó antes de llegar. Ganó por poco.",
  "¿Mi correo no es válido? Avísenle, lleva años trabajando.",
  "Abrí el teclado y perdí el botón de enviar.",
  "En móvil se ve perfecto si tienes dos pulgares derechos.",
  "Todo funciona al pasar el cursor. Mi teléfono manda saludos.",
  "Para leer la letra pequeña tuve que aceptar la letra pequeña.",
  "Hice zoom y media página se fue a vivir a la derecha.",
  "El modo oscuro dura hasta que abres el calendario.",
  "Son las tres de la mañana y la pantalla de carga es blanca.",
  "Cinco tipografías. Al menos dos parecen llevarse bien.",
  "El título ocupa toda la pantalla. Imagino que abajo pasa algo.",
  "El texto cabe perfecto en inglés. Ahora prueba con «Configuración».",
  "La foto de portada pesa más que mi paciencia.",
  "El vídeo empezó solo. Toda la oficina lo agradece.",
  "Qué bonita transición. Ya me aprendí los doce fotogramas.",
  "Pedí menos movimiento y el interruptor dio una voltereta.",
  "Pulsé Tab y el foco se fugó. Otra noche de búsqueda.",
  "Entré al diálogo con el teclado. Aún busco la salida.",
  "El lector de pantalla dice «botón, botón, botón». Qué poesía.",
  "Rojo o verde. Espero que nadie necesite otra pista.",
  "El gráfico tiene siete azules. Yo distingo el martes.",
  "La ayuda abre otra pestaña que me recomienda volver aquí.",
  "Busqué «café». Sin tilde sí hay. Qué delicado.",
  "Cero resultados. Los filtros siguen ahí, disfrutando del silencio.",
  "Ordené por precio y los patrocinados flotan. Fascinante.",
  "Guardé un favorito. Ahora falta encontrar los favoritos.",
  "El carrito se vació al iniciar sesión. Ahorré bastante.",
  "El envío gratis cuesta dos clics y una sorpresa al pagar.",
  "«Deshacer» duró dos segundos. Parpadeé.",
  "El aviso de cookies tapa el botón para rechazar las cookies.",
  "La página es infinita. El pie de página es una teoría.",
  "Un punto rojo sin nada nuevo. Me ha vuelto a ganar.",
];

type Mood = NekoCue["mood"] | "idle" | "typing" | "sending" | "sleep" | "stretch" | "yawn";

function useIdleNeko(enabled: boolean, expressive: boolean) {
  const [mood, setMood] = useState<Mood>("idle");
  const [remark, setRemark] = useState("");
  const avatar = useRef<SVGSVGElement>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const svg = avatar.current;
    setMood("idle");
    setRemark("");
    if (!svg || !enabled) return;
    let idleTimer: number, gestureTimer: number, remarkTimer: number, lookTimer: number;
    let sleeping = false, speaking = false;
    let lookAgain = Date.now() + 4000, lookUntil = 0, lastLook = 0;
    let lastActivity = 0;

    function schedule() {
      window.clearTimeout(idleTimer);
      if (document.hidden) return;
      idleTimer = window.setTimeout(() => {
        if (expressive) {
          speaking = true;
          setRemark(remarks[Math.floor(Math.random() * remarks.length)]);
          remarkTimer = window.setTimeout(() => {
            speaking = false;
            setRemark("");
          }, 7000);
        }
        idleTimer = window.setTimeout(() => {
          sleeping = true;
          setMood("yawn");
          gestureTimer = window.setTimeout(() => setMood("sleep"), 1700);
        }, 16000);
      }, 30000);
    }

    function activity(event: Event) {
      const now = Date.now();
      if (event.type === "pointermove" && now - lastActivity < 60) return;
      lastActivity = now;
      if (sleeping) {
        sleeping = false;
        window.clearTimeout(gestureTimer);
        setMood("stretch");
        gestureTimer = window.setTimeout(() => setMood("idle"), 1200);
      }
      if (speaking) {
        speaking = false;
        window.clearTimeout(remarkTimer);
        setRemark("");
      }
      schedule();

      // Brief glances only, with no React renders on pointer movement.
      if (reduced || !(event instanceof PointerEvent) || event.pointerType !== "mouse" || event.buttons) return;
      if (now > lookAgain) {
        lookUntil = now + 1900;
        lookAgain = now + (expressive ? 10000 : 24000);
        lookTimer = window.setTimeout(resetLook, 2000);
      }
      if (now > lookUntil || now - lastLook < 60) return;
      lastLook = now;
      const box = svg!.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (event.clientX - box.x - 40) / 220));
      const dy = Math.max(-1, Math.min(1, (event.clientY - box.y - 40) / 220));
      svg!.style.setProperty("--gaze-x", dx * 2.6 + "px");
      svg!.style.setProperty("--gaze-y", dy * 2 + "px");
    }
    function resetLook() {
      svg!.style.removeProperty("--gaze-x");
      svg!.style.removeProperty("--gaze-y");
    }

    const events = ["pointermove", "pointerdown", "keydown", "wheel", "input"];
    events.forEach(name => window.addEventListener(name, activity, { capture: true, passive: true }));
    document.addEventListener("visibilitychange", activity);
    schedule();
    return () => {
      window.clearTimeout(idleTimer);
      window.clearTimeout(gestureTimer);
      window.clearTimeout(remarkTimer);
      window.clearTimeout(lookTimer);
      resetLook();
      events.forEach(name => window.removeEventListener(name, activity, true));
      document.removeEventListener("visibilitychange", activity);
    };
  }, [enabled, expressive, reduced]);
  return { avatar, mood, remark };
}

type Props = {
  open: boolean;
  text: string;
  sending: boolean;
  result: "sent" | "error" | null;
  feedback: NekoCue | null;
  canPrepare: boolean;
  onAdvice: () => void;
};

export function Neko({ open, text, sending, result, feedback, canPrepare, onAdvice }: Props) {
  const expressive = useCanvasStore(s => s.nekoLevel === "expressive");
  const busy = useCanvasStore(s => s.prototypes.some(p => p.generationStatus === "generating"));
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    if (!open || !text) {
      setTyping(false);
      return;
    }
    setTyping(true);
    const timer = setTimeout(() => setTyping(false), 850);
    return () => clearTimeout(timer);
  }, [open, text]);

  const idle = useIdleNeko(!busy && !feedback && !open && !sending && !result, expressive);
  const mood = sending ? "sending" : result ?? (open ? typing ? "typing" : "alert" : feedback?.mood ?? idle.mood);
  const message = !open && !sending && !result ? feedback?.message ?? idle.remark : "";
  const fix = message ? feedback?.fix : undefined;
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!fix) {
      setHovered(false);
      setFocused(false);
      return;
    }
    if (hovered || focused) return;
    const timer = window.setTimeout(dismissCue, 20000);
    return () => window.clearTimeout(timer);
  }, [fix, hovered, focused]);
  return (
    <>
      <div aria-live={feedback ? "polite" : "off"} aria-atomic="true">
        {message && (
          <div className="rq-neko-comment os-squircle" data-action={!!fix}
            onPointerEnter={() => setHovered(true)} onPointerLeave={() => setHovered(false)}
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}>
            {fix && <div className="mb-1 flex gap-2 text-[11px] text-[var(--cs-ink-2)]">
              <span className="truncate">{fix.title}</span>
              {fix.viewport && <span className="shrink-0 tabular-nums">{fix.viewport}</span>}
            </div>}
            <span key={message}>{message}</span>
            {fix && (
              <div className="mt-2 flex items-center gap-1.5">
                <button type="button" className="rounded-full bg-[var(--cs-primary)] px-3 py-1.5 text-[var(--cs-on-primary)] hover:brightness-105" onClick={onAdvice}>
                  {canPrepare ? "Preparar ajuste" : "Ver frame"}
                </button>
                <button type="button" aria-label="Descartar consejo" className="grid size-7 place-items-center rounded-full hover:bg-[var(--cs-surface-highest)]" onClick={dismissCue}>
                  <X size={14} />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <NekoAvatar mood={mood} avatar={idle.avatar} />
    </>
  );
}

export function NekoAvatar({ mood, speaking, preview, avatar }: {
  mood: Mood; speaking?: boolean; preview?: boolean; avatar?: React.RefObject<SVGSVGElement | null>;
}) {
  return (
    <svg aria-hidden="true" ref={avatar} className={`rq-neko pointer-events-none select-none ${preview ? "relative shrink-0" : "absolute bottom-full"}`}
      data-speaking={speaking} data-preview={preview}
      width="80" height="80" viewBox="0 0 80 80" data-mood={mood}>
      <g fill="#25252a" stroke="none">
        <path fill="#1c1c21" d="M6 80Q6 57 30 51H58Q76 54 72 80Z"/>
        <g className="neko-head">
          <path fill="#1e1e23" d="M15 30Q18 14 41 11Q58 8 69 19L74 23L70 22Q72 29 76 30L73 31Q77 34 76 38L73 35Q74 42 77 41Q76 44 72 44L72 49L70 47Q70 50 67 51L69 55L55 57L21 58L19 52L15 54L16 51L12 52Q16 50 13 45L12 48Q8 43 12 38L7 40Z"/>
          <g className="neko-ear">
            <path d="M14 29Q7 15 9 11Q18 10 32 15Z"/>
            <path fill="#edbcb9" d="M15 26L10.5 13.5L24 20Z"/>
            <path fill="#fff9fa" d="M16 26L12 22L15 21L12 18Q18 17 22 22Z"/>
          </g>
          <g className="neko-ear right-ear">
            <path d="M45 14Q58 10 64 9Q67 17 62 29Z"/>
            <path fill="#edbcb9" d="M49 17L62 12Q63 18 61 25Z"/>
            <path fill="#fff9fa" d="M49 18L55 15L54 17L59 16L57 18Q61 19 61 24L58 22L58 26Z"/>
          </g>
          <path fill="#fbe5df" d="M20 39Q24 26 39 28L58 45L57 51Q61 47 63 52Q64 56 58 56L48 64L26 61Q20 58 20 39Z"/>
          <g className="neko-eyes">
            <path fill="#fffafa" d="M21 45H31V51Q23 53 21 45M40 46H50L48 52Q42 54 40 46"/>
            <path fill="var(--cs-primary)" d="M24 45H31V49Q31 52 28 52T24 45M42 46H49V49Q49 53 45 53T42 46"/>
            <path fill="#303045" d="M24 45H31V50Q28 47 25 50ZM42 46H49L48 51Q45 48 42 51Z"/>
            <path fill="#17161c" d="M20 45H32V47L20 46.5ZM39 45.5L51 46V48L39 47Z"/>
            <circle fill="white" cx="29" cy="51" r=".8"/>
            <circle fill="white" cx="46" cy="52" r=".8"/>
          </g>
          <path className="neko-closed" stroke="#312936" strokeWidth="1.5" fill="none" strokeLinecap="round" d="M22 48q4 4 9 1m9 0q4 3 9 0" />
          <ellipse className="neko-yawn" fill="#855e60" cx="33" cy="55" rx="2.3" ry="2.5" />
          <path className="neko-smile" d="M22 49Q26 41 31 49Q26 45 22 49M40 49Q45 41 49 49Q45 45 40 49"/>
          <ellipse fill="#efaead" cx="24" cy="53" rx="2.2" ry=".9"/>
          <ellipse fill="#efaead" cx="50" cy="54" rx="2.2" ry=".9"/>
          <path fill="#855e60" d="M32 56l2 .3v.6l-2-.3Z"/>
          <path d="M40 13Q34 6 26 10Q34 3 40 10Q45 7 51 12L46 14Q58 16 64 32L63 26Q69 31 70 42L66 39Q67 49 61 48L62 45Q60 51 54 54L55 49L48 53Q52 48 46 43L40 34Q39 43 42 47L39 46L41 49Q33 49 30 42L32 48Q26 42 26 35Q19 44 24 51Q16 50 15 41L14 44L12 37L7 40Q13 34 14 28L8 34Q11 22 22 18Q31 9 40 13Z"/>
          <path fill="#333338" d="M19 25Q20 22 24 21L23 24L21 23ZM49 23L52 24L54 22L57 27L54 26L50 27Z"/>
        </g>
        <path fill="#28282d" d="M3 80Q2 69 18 61L23 58L38 60Q53 50 69 56Q73 57 71 61Q78 69 72 76L70 80Z"/>
        <path fill="#1c1c22" d="M12 80Q15 57 29 58L42 60Q58 57 70 63Q56 60 49 62Q66 64 73 76L74 80Z"/>
        <path fill="#303035" d="M16 80Q16 56 29 58L42 60Q53 63 60 71L67 77L63 72L74 80Z"/>
      </g>
    </svg>
  );
}
