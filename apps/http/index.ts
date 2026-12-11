import express from "express";
import cors from "cors";
import { prisma } from "db";
import { createClient } from "redis";

const client = createClient();
await client.connect();

const app = express();

app.use(express.json());
app.use(cors());

app.post("/submission", async (req, res) => {
  const { code, language } = req.body;

  if (typeof code !== "string") {
    return res.status(400).json({
      message: "invalid code",
    });
  }
  try {
    const response = await prisma.submissions.create({
      data: {
        language,
        code,
        status: "Processing",
      },
    });

    await client.lPush(
      "problems",
      JSON.stringify({ submissionId: response.id, code, language }),
    );

    res.status(200).json({
      message: "Processing",
      id: response.id,
    });
  } catch (error) {
    return res.status(500).json({
      message: "server error",
    });
  }
});

app.get("/submission/:submissionId", async (req, res) => {
  const submissionId = req.params.submissionId;
  if (typeof submissionId !== "string") {
    res.status(400).json({ message: "Invalid submission id" });
    return;
  }

  const response = await prisma.submissions.findUnique({
    where: {
      id: submissionId,
    },
  });
  if (!response)
    return res.status(404).json({
      message: "id not found",
    });
  res.status(200).json({
    submission: response,
  });
});

app.listen(4001, () => {
  console.log("server started");
});
