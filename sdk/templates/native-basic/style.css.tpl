/* cqi follows the game container (the preview frame); the vw line is the fallback. Without a container, cqi matches the viewport. */
.sdk-starter {
    width: min(100%, 680px);
    margin: auto;
    padding: clamp(24px, 6vw, 64px);
    padding: clamp(24px, 6cqi, 64px);
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 24px;
    color: #f4fbff;
    text-align: center;
    background: radial-gradient(circle at top, #16445b, #0b1a22 64%);
}

.sdk-starter__eyebrow {
    color: #66e5ff;
    font-size: 0.72rem;
    font-weight: 800;
    letter-spacing: 0.16em;
}

.sdk-starter h2 {
    margin: 8px 0 24px;
    font-size: clamp(2rem, 8vw, 4rem);
    font-size: clamp(2rem, 8cqi, 4rem);
}

.sdk-starter output {
    display: block;
    margin-bottom: 24px;
    font-size: clamp(1.5rem, 6vw, 3rem);
    font-size: clamp(1.5rem, 6cqi, 3rem);
    font-weight: 900;
}

.sdk-starter button {
    min-width: 150px;
    min-height: 52px;
    border: 0;
    border-radius: 999px;
    color: #06202b;
    background: linear-gradient(90deg, #67e8f9, #5eead4);
    font: inherit;
    font-weight: 900;
    cursor: pointer;
}

.sdk-starter button:disabled {
    cursor: default;
    opacity: 0.7;
}

