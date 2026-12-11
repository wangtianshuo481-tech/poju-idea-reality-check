// Test-preview transport only. A chunk boundary can fall inside a UTF-8 code
// point, so the decoder must retain partial bytes until the next chunk.
export async function readQAJson(chunks) {
    const decoder = new TextDecoder('utf-8', {fatal: true});
    let text = '', bytes = 0;
    for await (const chunk of chunks) {
        bytes += chunk.byteLength;
        if (bytes > 9 * 1024 * 1024) throw Error('QA body too large');
        text += decoder.decode(chunk, {stream: true});
    }
    text += decoder.decode();
    return text ? JSON.parse(text) : undefined;
}
