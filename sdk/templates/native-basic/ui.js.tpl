import { GameUI } from '../../shared/interfaces.js';
import './style.css';

export default class __GAME_CLASS__UI extends GameUI {
    render(container, state) {
        this.container = container;
        container.innerHTML = `
            <section class="sdk-starter" aria-label="__GAME_NAME__">
                <p class="sdk-starter__eyebrow">HANPANN SDK v1</p>
                <h2>__GAME_NAME__</h2>
                <output aria-live="polite">${state.score} / ${state.target}</output>
                <button type="button" data-game-action="tap" ${state.status !== 'playing' ? 'disabled' : ''}>
                    ${state.status === 'finished' ? 'COMPLETE!' : 'TAP'}
                </button>
            </section>
        `;
    }

    bindEvents(container, onMove) {
        this.onMove = onMove;
        if (this.boundContainer === container) return;
        this.boundContainer = container;
        this.controller = new AbortController();
        container.addEventListener('click', (event) => {
            if (event.target.closest?.('[data-game-action="tap"]')) {
                this.onMove?.({ type: 'tap' });
            }
        }, { signal: this.controller.signal });
    }

    destroy() {
        this.controller?.abort();
        this.controller = null;
        this.boundContainer = null;
        this.container = null;
        this.onMove = null;
    }
}

