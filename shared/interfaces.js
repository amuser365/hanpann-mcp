/**
 * Hanpann SDK v1 state contract.
 * Persisted states must be JSON-serializable. Board, player and score fields
 * are game-specific and are not required for every genre.
 * See docs/HANPANN_SDK_V1.md for the complete lifecycle contract.
 *
 * @typedef {Object} GameState
 * @property {string} gameId - Must match the registered GameModule id.
 * @property {string} [status] - Common values include playing, gameover, finished and draw.
 * @property {number} [version] - Game-owned persisted-state version.
 * @property {number} [score] - Current score when the game uses score.
 * @property {number} [stage] - Current stage when the game uses stages.
 */

/** Interface for deterministic game rules and state transitions. */
class GameEngine {
    /**
     * Set up the initial state for the game.
     * @param {Object} config - Game-specific configuration
     * @returns {GameState}
     */
    initialize(config) {
        throw new Error("Method 'initialize' must be implemented.");
    }

    /**
     * Validate if a move is legal.
     * @param {GameState} state 
     * @param {any} move 
     * @returns {boolean}
     */
    isValidMove(state, move) {
        throw new Error("Method 'isValidMove' must be implemented.");
    }

    /**
     * Apply a validated move and return the complete next state.
     */
    applyMove(state, move) {
        throw new Error("Method 'applyMove' must be implemented.");
    }

    /**
     * Check game status without mutating state.
     */
    checkGameOver(state) {
        throw new Error("Method 'checkGameOver' must be implemented.");
    }

    /**
     * Generate possible moves (useful for AI and UI hints).
     */
    getLegalMoves(state) {
        return [];
    }
}

/**
 * Interface for rendering the game UI and translating input into moves.
 */
class GameUI {
    /**
     * Render the current state inside the platform-provided container.
     */
    render(container, state) {
        throw new Error("Method 'render' must be implemented.");
    }

    /**
     * Attach listeners without duplicating them across repeated renders.
     */
    bindEvents(container, onMove) {
        throw new Error("Method 'bindEvents' must be implemented.");
    }

    /**
     * Cleanup listeners, animation frames, timers, audio and network resources.
     */
    destroy(container) {
        // Optional cleanup
    }
}

/**
 * Metadata for registering a game to the platform.
 */
const GameModule = {
    id: "game-id",
    name: "Game Name",
    description: "Brief description",
    engine: new GameEngine(),
    ui: new GameUI(),
    configSchema: {}, // Reserved v1 configuration schema.
    persistence: {
        version: 1,
        resume: true,
        summarize: (state) => ({ score: state.score || 0, stage: state.stage || 0 })
    }
};

export { GameEngine, GameUI, GameModule };
