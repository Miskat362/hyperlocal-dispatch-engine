import 'dotenv/config';

const port = Number(process.env.PORT ?? 3000);

async function main(): Promise<void> {
  console.log(`Logistics API starting on port ${port}`);
  // Full wiring added in later tasks.
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
