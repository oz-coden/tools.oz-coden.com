// Decorative line icons. The heading or button supplies the accessible name.
const paths = new Map([
    ['expand', 'M9 4H4v5M15 4h5v5M20 15v5h-5M9 20H4v-5'],
    ['shrink', 'M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4'],
    ['run', 'M6 4l13 8-13 8Z'],
    ['stop', 'M5 5h14v14H5z'],
    ['window', 'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2ZM3 9h18M6 6.5h.1M9 6.5h.1M10.5 12l4 2.5-4 2.5Z'],
    ['open', 'M3 17V5h6l2 3h8v3M3 19l3-8h16l-3 8Z'],
    ['compare', 'M4 7h16l-4-4M20 17H4l4 4'],
    ['prev', 'M6 14l6-6 6 6'],
    ['next', 'M6 10l6 6 6-6'],
    ['edit', 'M12 4H5a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-7 M16 5l3 3 M9 15l1-4 8-8a2.12 2.12 0 0 1 3 3l-8 8z'],
    ['settings', 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10 M7 4h4v4H7z M13 10h4v4h-4z M7 16h4v4H7z'],
    ['preview', 'M2 12Q12 -3 22 12Q12 27 2 12Z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0'],
    ['result', 'M4 5h16M4 10h12M4 15h16M4 20h9'],
    ['stats', 'M4 3v17h17M9 15V9m5 6V4m5 11v-4'],
    ['code', 'M7 7l-5 5 5 5m10-10 5 5-5 5M14 4l-4 16'],
    ['search', 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 1 1 13 0M15 15l6 6'],
    ['bookmark', 'M5 21V5q0-2 2-2h10q2 0 2 2v16l-7-5z'],
    ['guide', 'M12 6Q8 3 2 5v14q6-2 10 1 4-3 10-1V5q-6-2-10 1v14'],
    ['save', 'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5']
]);

export function toolIcons(html) {
    return html.replace(/<!-- TOOL_ICON (\S+) -->/g, (_, key) => {
        if (!paths.has(key)) throw Error('Unknown tool icon: ' + key);
        return `<svg class="tool-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths.get(key)}"/></svg>`;
    });
}
