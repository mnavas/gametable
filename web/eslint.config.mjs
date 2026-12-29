import next from "eslint-config-next/core-web-vitals";

export default [
  { ignores: [".next/**", "next-env.d.ts"] },
  ...next,
  {
    rules: {
      // Pages here load their data in an effect when they open; these two advise against it.
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/immutability": "off",
      // "Latest value" refs for sockets and canvas handlers, and plain pictures from the server.
      "react-hooks/refs": "off",
      "@next/next/no-img-element": "off",
    },
  },
];
