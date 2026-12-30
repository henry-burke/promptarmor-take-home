import next from "eslint-config-next/core-web-vitals";
const config = [...next, { ignores: [".local/**", ".next/**"] }];
export default config;
