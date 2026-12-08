import { GameEngine } from '../../shared/interfaces.js';

export default class __GAME_CLASS__Engine extends GameEngine {
    initialize(config = {}) {
        return {
            gameId: '__GAME_ID__',
            version: 1,
            status: 'playing',
            score: 0,
            stage: 1,
            target: Number(config.target) || 10,
        };
    }

    isValidMove(state, move) {
        return state?.status === 'playing' && move?.type === 'tap';
    }

    applyMove(state) {
        const score = state.score + 1;
        return {
            ...state,
            score,
            status: score >= state.target ? 'finished' : 'playing',
        };
    }

    checkGameOver(state) {
        const isFinished = state?.status === 'finished';
        return { isFinished, winner: isFinished ? 'player' : null };
    }

    getLegalMoves(state) {
        return state?.status === 'playing' ? [{ type: 'tap' }] : [];
    }
}

