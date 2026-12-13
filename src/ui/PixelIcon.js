// Silhouettes on a 16-unit grid. Colour comes from the control or readout.
const ink = {
    pda: 'M3 1h9v1h2v12h-2v1H3v-1H2V2h1z M4 3v6h8V3z M5 5h1v1H5zm2 0h3v1H7zm-2 2h6v1H5z M4 11v2h2v-2zm5 0v1h3v-1z',
    pack: 'M6 1h4v2h2v1h1v4h2v6h-2v1H3v-1H1V8h2V4h1V3h2z M7 2v1h2V2z M5 5v2h6V5z M4 9v5h1v-3h6v3h1V9z',
    stats: 'M1 9h3v5H1zm5-4h3v9H6zm5-3h3v12h-3z',
    archive: 'M1 3h6v1h7v2H1zm0 4h14v6h-1v1H2v-1H1z M6 9v2h4V9z',
    signals: 'M7 6h2v1h1v2H9v6H7V9H6V7h1z M4 5h2v1H5v4h1v1H4v-1H3V6h1z M10 5h2v1h1v4h-1v1h-2v-1h1V6h-1z M2 2h2v1H3v1H2v8h1v1h1v1H2v-1H1v-2H0V5h1V3h1z M12 2h2v1h1v2h1v6h-1v2h-1v1h-2v-1h1v-1h1V4h-1V3h-1z',
    chip: 'M3 3h10v10H3z M5 5v6h6V5z M6 6h4v4H6z M4 1h2v2H4zm3 0h2v2H7zm3 0h2v2h-2zM4 13h2v2H4zm3 0h2v2H7zm3 0h2v2h-2z M1 4h2v2H1zm0 3h2v2H1zm0 3h2v2H1z M13 4h2v2h-2zm0 3h2v2h-2zm0 3h2v2h-2z',
    heart: 'M1 4h1V3h4v1h1v1h2V4h1V3h4v1h1v5h-1v1h-1v1h-1v1h-1v1h-1v1H9v1H7v-1H6v-1H5v-1H4v-1H3v-1H2V9H1z M3 5v2h1V6h1V5z',
    food: 'M3 2h5v1h2v4H9v2H7v1H5V9H3V8H2V6H1V4h1V3h1z M3 4v2h1V5h2V4z M9 9h2v1h1v1h3v2h-2v2h-2v-3h-1v-1H9z',
    moon: 'M5 2h4v1H7v2H6v3h1v2h2v1h3v-1h2v2h-1v1h-2v1H5v-1H3v-2H2V5h1V4h1V3h1z M12 2h1v2h2v1h-2v2h-1V5h-2V4h2z',
    companion: 'M6 1h4v1h1v5h-1v1H6V7H5V2h1z M5 9h6v1h2v1h1v4H2v-4h1v-1h2z',
    clock: 'M5 1h6v1h2v1h1v2h1v6h-1v2h-1v1h-2v1H5v-1H3v-1H2v-2H1V5h1V3h1V2h2z M5 3v1H4v1H3v6h1v1h1v1h6v-1h1v-1h1V5h-1V4h-1V3z M7 4h2v4h2v2H7z',
    journal: 'M3 2h3V1h4v1h3v1h1v11h-1v1H3v-1H2V3h1z M4 4v9h8V4h-2v1H6V4z M5 7h6v2H5zm0 3h4v1H5z',
    map: 'M1 4h2V3h2V2h2v1h2v1h2V3h2V2h2v11h-2v1h-2v1H9v-1H7v-1H5v1H3v1H1z M3 5v7h1v-1h1V4H4v1z M7 5v6h1v1h1V6H8V5z M11 6v7h1v-1h1V5h-1v1z',
    play: 'M4 2h2v1h2v1h2v1h2v1h2v4h-2v1h-2v1h-2v1H6v1H4z',
    pause: 'M3 2h4v12H3zm6 0h4v12H9z',
    save: 'M1 1h11v1h1v1h1v1h1v11H1z M4 2v4h7V2z M5 2h2v3H5z M4 9v5h8V9z',
    settings: 'M1 3h3V2h3v1h8v2H7v1H4V5H1zm0 4h8V6h3v1h3v2h-3v1H9V9H1zm0 4h4v-1h3v1h7v2H8v1H5v-1H1z',
    book: 'M1 2h5v1h4V2h5v11h-5v1H6v-1H1z M3 4v7h3v1h1V5H6V4z M9 5v7h1v-1h3V4h-3v1z',
    exit: 'M2 1h8v2H4v10h6v2H2z M7 7h5V6h-1V5h-1V4h2v1h1v1h1v1h1v2h-1v1h-1v1h-1v1h-2v-1h1v-1h1V9H7z',
    music: 'M5 3h4V2h3V1h2v11h-1v1h-3v-1H9v-2h1V9h2V5h-2v1H7v8H6v1H3v-1H2v-2h1v-1h2z',
    scan: 'M1 1h5v2H3v3H1zm9 0h5v5h-2V3h-3zM1 10h2v3h3v2H1zm12 0h2v5h-5v-2h3z M7 5h2v2h2v2H9v2H7V9H5V7h2z',
    pin: 'M5 1h6v1h2v2h1v5h-1v1h-1v1h-1v1h-1v1H9v2H7v-2H6v-1H5v-1H4v-1H3V9H2V4h1V2h2z M6 4v4h4V4z',
};

export function pixelIcon(name) {
    return `<svg class="pixel-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor" fill-rule="evenodd" shape-rendering="crispEdges"><path d="${ink[name]}"/></svg>`;
}
