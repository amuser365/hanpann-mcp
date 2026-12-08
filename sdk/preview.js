import { eventBus } from '../platform/core/event_bus.js';

const ID_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const params = new URLSearchParams(window.location.search);
const gameId = params.get('game') || '';
const stage = document.querySelector('#preview-game');
const viewport = document.querySelector('#preview-viewport');
const statusNode = document.querySelector('#preview-status');
const serializationNode = document.querySelector('#preview-serialization');
const stateNode = document.querySelector('#preview-state');
const titleNode = document.querySelector('#preview-title');
const descriptionNode = document.querySelector('#preview-description');
const errorsNode = document.querySelector('#preview-errors');
const errorTextNode = document.querySelector('#preview-error-text');

let gameModule = null;
let state = null;
let paused = false;
let destroyed = false;

function describeError(error) {
    if (error instanceof Error) return error.stack || error.message;
    return String(error);
}

function showError(error) {
    errorsNode.hidden = false;
    errorTextNode.textContent = describeError(error);
    statusNode.textContent = '오류 발생';
}

function requireMethod(target, method, label) {
    if (typeof target?.[method] !== 'function') throw new Error(`${label}.${method}() is required.`);
}

function validateModule(module) {
    if (!module || typeof module !== 'object') throw new Error('The game must default-export a GameModule object.');
    if (module.id !== gameId) throw new Error(`GameModule id "${module.id}" does not match folder id "${gameId}".`);
    for (const method of ['initialize', 'isValidMove', 'applyMove', 'checkGameOver']) requireMethod(module.engine, method, 'engine');
    for (const method of ['render', 'bindEvents', 'destroy']) requireMethod(module.ui, method, 'ui');
}

function inspectSerialization(nextState) {
    try {
        const json = JSON.stringify(nextState);
        const restored = JSON.parse(json);
        if (restored?.gameId !== gameId) throw new Error('Restored state lost its gameId.');
        serializationNode.textContent = `통과 · ${new Blob([json]).size.toLocaleString()} bytes`;
        serializationNode.dataset.result = 'pass';
    } catch (error) {
        serializationNode.textContent = '실패';
        serializationNode.dataset.result = 'fail';
        showError(new Error(`GameState JSON round-trip failed: ${error.message}`));
    }
}

function render() {
    if (!gameModule || !state || destroyed) return;
    gameModule.ui.render(stage, state);
    gameModule.ui.bindEvents(stage, handleMove);
    stateNode.textContent = JSON.stringify(state, null, 2);
    inspectSerialization(state);
    const result = gameModule.engine.checkGameOver(state) || {};
    statusNode.textContent = result.isFinished ? '게임 종료' : paused ? '일시정지' : '실행 중';
}

function handleMove(move) {
    if (paused || destroyed) return;
    try {
        if (!gameModule.engine.isValidMove(state, move)) {
            statusNode.textContent = `거부된 Move: ${move?.type || 'unknown'}`;
            return;
        }
        state = gameModule.engine.applyMove(state, move);
        if (!state || typeof state !== 'object') throw new Error('engine.applyMove() must return a complete GameState object.');
        if (state.gameId !== gameId) throw new Error(`GameState.gameId must remain "${gameId}".`);
        render();
    } catch (error) {
        showError(error);
    }
}

function destroyGame() {
    if (!gameModule || destroyed) return;
    destroyed = true;
    try { gameModule.ui.destroy(stage); }
    catch (error) { showError(new Error(`ui.destroy() failed: ${error.message}`)); }
    eventBus.emit('game:pause:changed', { paused: true });
}

function startGame({ restart = false } = {}) {
    if (!gameModule) return;
    if (restart) {
        try { gameModule.ui.destroy(stage); }
        catch (error) { showError(new Error(`ui.destroy() failed during restart: ${error.message}`)); }
    }
    destroyed = false;
    paused = false;
    const config = restart
        ? gameModule.getRestartConfig?.(state) || gameModule.getInitialConfig?.() || {}
        : gameModule.getInitialConfig?.() || {};
    state = gameModule.engine.initialize(config);
    if (!state || typeof state !== 'object') throw new Error('engine.initialize() must return a GameState object.');
    if (state.gameId !== gameId) throw new Error(`Initial GameState.gameId must be "${gameId}".`);
    eventBus.emit('game:pause:changed', { paused: false });
    render();
}

function setViewport(size) {
    viewport.dataset.size = size;
    document.querySelectorAll('[data-preview-action="desktop"], [data-preview-action="mobile"]').forEach((button) => {
        button.setAttribute('aria-pressed', String(button.dataset.previewAction === size));
    });
}

document.querySelector('.preview-actions').addEventListener('click', (event) => {
    const button = event.target.closest('[data-preview-action]');
    if (!button) return;
    const action = button.dataset.previewAction;
    if (action === 'desktop' || action === 'mobile') setViewport(action);
    if (action === 'restart') {
        try { startGame({ restart: true }); } catch (error) { showError(error); }
    }
    if (action === 'pause' && gameModule && !destroyed) {
        paused = !paused;
        button.textContent = paused ? '계속하기' : '일시정지';
        eventBus.emit('game:pause:changed', { paused });
        render();
    }
});

window.addEventListener('error', (event) => showError(event.error || event.message));
window.addEventListener('unhandledrejection', (event) => showError(event.reason));
window.addEventListener('pagehide', destroyGame);

async function bootPreview() {
    if (!ID_PATTERN.test(gameId)) throw new Error('Open this page with ?game=<lowercase-kebab-case-id>.');
    const loaded = await import(/* @vite-ignore */ `../games/${gameId}/index.js`);
    gameModule = loaded.default;
    validateModule(gameModule);
    titleNode.textContent = `${gameModule.name || gameId} · SDK Preview`;
    descriptionNode.textContent = `${gameId} · 운영 기록, 로그인, 리더보드 전송이 비활성화된 격리 실행`;
    document.title = `${gameModule.name || gameId} · Hanpann SDK Preview`;
    startGame();
}

bootPreview().catch(showError);
