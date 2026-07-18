import {useEffect} from 'react';

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const DIRECTIONS = {
  ArrowUp: {x: 0, y: -1},
  ArrowDown: {x: 0, y: 1},
  ArrowLeft: {x: -1, y: 0},
  ArrowRight: {x: 1, y: 0},
};

function center(rect) {
  return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
}

// Navegação espacial por setas para controle remoto de TV (D-pad).
// Move o foco para o elemento visível mais próximo na direção pressionada.
export function useSpatialNav() {
  useEffect(() => {
    function onKeyDown(event) {
      const dir = DIRECTIONS[event.key];
      if (!dir) return;

      const active = document.activeElement;
      const tag = active?.tagName;
      // Setas dentro de campos de texto mantêm o comportamento nativo.
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const candidates = Array.from(document.querySelectorAll(FOCUSABLE)).filter(
        (el) => el.offsetParent !== null,
      );
      if (candidates.length === 0) return;

      if (!active || !candidates.includes(active)) {
        candidates[0].focus();
        event.preventDefault();
        return;
      }

      const from = center(active.getBoundingClientRect());
      let best = null;
      let bestScore = Infinity;

      for (const el of candidates) {
        if (el === active) continue;
        const to = center(el.getBoundingClientRect());
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const forward = dx * dir.x + dy * dir.y;
        if (forward <= 1) continue; // precisa estar na direção pedida
        const sideways = Math.abs(dx * dir.y) + Math.abs(dy * dir.x);
        const score = forward + sideways * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = el;
        }
      }

      if (best) {
        best.focus();
        best.scrollIntoView({block: 'nearest', inline: 'nearest'});
        event.preventDefault();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
