import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';

const prisma = new PrismaClient();

async function main() {
  const passwordHash = await bcrypt.hash('DemoPass123!', 10);

  const demoUser = await prisma.user.upsert({
    where: { email: 'demo@cleverhumanizer.ai' },
    update: {},
    create: {
      email: 'demo@cleverhumanizer.ai',
      name: 'Demo Writer',
      passwordHash,
      marketingConsent: false,
      dailyWordLimit: 50000,
      wordsUsed: 139,
    },
  });

  // Showcase widgets matching cleverhumanizer.ai /api embed IDs
  await prisma.embedWidget.upsert({
    where: { publicId: '26906f8d9c0446e492aa39626cceff26' },
    update: {},
    create: {
      publicId: '26906f8d9c0446e492aa39626cceff26',
      userId: demoUser.id,
      name: 'Clever AI Detector Showcase Widget',
      tool: 'detect',
      allowedOriginsJson: JSON.stringify(['*', 'http://localhost:5173', 'http://127.0.0.1:5173']),
      themeDefault: 'light',
      showCredit: true,
      enabled: true,
    },
  });

  await prisma.embedWidget.upsert({
    where: { publicId: 'ee6c9758164d412aaa4c58c9c67b68c6' },
    update: {},
    create: {
      publicId: 'ee6c9758164d412aaa4c58c9c67b68c6',
      userId: demoUser.id,
      name: 'Clever AI Humanizer Showcase Widget',
      tool: 'humanize',
      allowedOriginsJson: JSON.stringify(['*', 'http://localhost:5173', 'http://127.0.0.1:5173']),
      themeDefault: 'light',
      showCredit: true,
      enabled: true,
    },
  });

  const existingJobs = await prisma.writingJob.count({ where: { userId: demoUser.id } });
  if (existingJobs === 0) {
    const sampleInput =
      "In today's rapidly evolving digital landscape, artificial intelligence has become an indispensable tool for businesses of all sizes. It is important to note that companies leveraging these technologies often experience significant improvements in operational efficiency.";
    const sampleOut1 =
      "With technology changing fast, most companies now rely on AI every day. Teams that put these tools to work usually get a lot more done with less busywork.";
    const sampleOut2 =
      "AI tools have become part of daily operations for companies big and small. Organizations adopting them tend to move faster and cut down repetitive manual tasks.";

    await prisma.writingJob.create({
      data: {
        id: uuidv4(),
        numericId: 60753577,
        userId: demoUser.id,
        typeGeneration: 'humanize',
        style: 'casual',
        inputText: sampleInput,
        inputHtml: `<p>${sampleInput}</p>`,
        status: 'completed',
        wordCount: 36,
        startedAt: new Date(),
        finishedAt: new Date(),
        resultJson: JSON.stringify({
          text: sampleOut1,
          text2: sampleOut2,
          id: null,
          guest_text_id: 60753577,
          tags: [],
          language: 'English',
        }),
      },
    });
  }

  console.log('Seed completed: demo@cleverhumanizer.ai / DemoPass123! and showcase widgets ready.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

