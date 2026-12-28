export const loginInput = `
  Deno.env.delete("CI");
  Deno.stdin.isTerminal = () => true;
  Deno.stdin.setRaw = () => {};

  const keys = new TextEncoder().encode("operator@example.com\\rtest-password\\r").values();
  Deno.stdin.read = async (buffer) => {
    const key = keys.next();
    if (key.done) throw new Error("Unexpected login prompt");
    buffer[0] = key.value;
    return 1;
  };
`;
