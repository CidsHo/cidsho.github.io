// Shared 24-unit outline geometry for the dock, filters, pager and contacts.
const paths = {
    zoom: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6m-3-3v6',
    shrink: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6M7 10h6',
    expand: 'M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5',
    restore: 'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
    tag: 'M1.6 11 7 5.6a3 3 0 0 1 2.1-.9h11.4a2 2 0 0 1 2 2v10.6a2 2 0 0 1-2 2H9.1a3 3 0 0 1-2.1-.9L1.6 13a1.4 1.4 0 0 1 0-2ZM9 12a1.65 1.65 0 1 0-3.3 0A1.65 1.65 0 1 0 9 12Z',
    notes: 'M3 4h8l10 10-7 7L3 10ZM7 7.5a.9.9 0 1 1 1.8 0 .9.9 0 1 1-1.8 0Z',
    first: 'M5 5v14M19 5l-8 7 8 7',
    last: 'M19 5v14M5 5l8 7-8 7',
    pin: 'M20 10c0 5.3-8 12-8 12s-8-6.7-8-12a8 8 0 1 1 16 0ZM15 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
    calendar: 'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2ZM7.5 3v4M16.5 3v4M3 10h18',
    info: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6M12 7v.2',
    categories: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    star: 'm12 2 3 6.5 7 .9-5.2 5 1.4 7-6.2-3.5-6.2 3.5 1.4-7-5.2-5 7-.9z',
    archive: 'M3 4h18v5H3z M4.5 9v9.5A1.5 1.5 0 0 0 6 20h12a1.5 1.5 0 0 0 1.5-1.5V9 M10 13h4',
    search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0M16 16l5 5',
    curated: 'M10 3c.8 6 2 8 8 9-6 1-7.2 3-8 9-.9-6-2-8-8-9 6-1 7.1-3 8-9ZM19 2v5m-2.5-2.5h5',
    desc: 'M6 4v16m-4-4 4 4 4-4M12 5h10M12 10h7M12 15h4',
    asc: 'M6 20V4m-4 4 4-4 4 4M12 9h4M12 14h7M12 19h10',
    games: 'M8 6h8q4 0 5 6l1 5q-.5 4-4 1l-3-3H9l-3 3q-3.5 3-4-1l1-5q1-6 5-6ZM6 11h4m-2-2v4m7-1h.1m2-2h.1',
    interaction: 'M4 4l6 17 2-8 8-2L4 4Zm11 11 5 5M15 3v2m5 0-2 2',
    photography: 'M4 7h3l2-3h6l2 3h3a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2ZM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
    art: 'M4 20c4-1 1-5 5-6 4-1 6 4 2 6-2 1-5 1-7 0Zm5-6L19 3a1.5 1.5 0 0 1 2 2l-8 12',
    journal: 'M5 3h14v18H5zM9 8h6m-6 4h6m-6 4h3',
    previous:'M20 12H4m7-7-7 7 7 7', next:'M4 12h16m-7-7 7 7-7 7',
    up:'M12 20V4m-7 7 7-7 7 7', open:'M5 19 19 5M6 5h13v13', close:'M6 6l12 12M18 6 6 18',
    shuffle:'M3 6h2c6 0 7 12 13 12h3l-3-3m0 6 3-3M3 18h2c2 0 3-1 5-3m4-6q2-3 4-3h3l-3-3m0 6 3-3',
    mail:'M3 5h18v14H3zM3 6l9 7 9-7',
    phone:'M6 3h3l2 5-3 2c1 3 3 5 6 6l2-3 5 2v3c0 2-1 3-3 3C10 20 4 14 3 6q0-3 3-3Z',
    copy:'M9 9h12v12H9zM5 15H3V3h12v2', check:'M4 12l5 5L20 6'
};
export function icon(key) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', paths[key]);
    svg.setAttribute('class','line-icon');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.append(path);
    return svg;
}
