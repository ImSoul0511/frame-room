const required = ['VITE_API_URL', 'VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY'];
const missing = required.filter((name) => !process.env[name]?.trim());

if (missing.length) {
  process.stderr.write(`Missing hosted web build variables: ${missing.join(', ')}\n`);
  process.exitCode = 1;
} else {
  for (const name of ['VITE_API_URL', 'VITE_SUPABASE_URL']) {
    const url = URL.parse(process.env[name]);
    if (url?.protocol !== 'https:' || url.username || url.password) {
      process.stderr.write(`${name} must be an HTTPS URL without credentials.\n`);
      process.exitCode = 1;
    }
  }
}
