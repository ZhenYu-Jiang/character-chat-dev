/** Keep incomplete lines across network chunks (including split CRLF and UTF-8). */
export function createSSEParser(onData: (data: string) => void) {
  let buffer = "";
  let data: string[] = [];
  function line(value: string) {
    if (!value) {
      if (data.length) onData(data.join("\n"));
      data = [];
    } else if (value === "data" || value.startsWith("data:")) {
      data.push(value.slice(5).replace(/^ /, ""));
    }
  }
  return {
    push(chunk: string) {
      buffer += chunk;
      let end: number;
      while ((end = buffer.indexOf("\n")) !== -1) {
        line(buffer.slice(0, end).replace(/\r$/, ""));
        buffer = buffer.slice(end + 1);
      }
    },
    finish() {
      if (buffer) line(buffer.replace(/\r$/, ""));
      buffer = "";
      line("");
    },
  };
}
