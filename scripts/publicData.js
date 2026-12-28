// A hover and the following click can need the same catalog before the first
// request finishes. Only the static site assets use this cache.
const requests = new Map();

export function publicData(path) {
    if (!requests.has(path)) {
        const request = fetch(new URL('../assets/' + path + '.json', import.meta.url))
            .then(response => {
                if (!response.ok) throw Error(response.statusText);
                return response.json();
            });
        requests.set(path, request);
        request.catch(() => requests.delete(path));
    }
    return requests.get(path);
}
