import { createClient } from "redis";
import fs from "fs";
import path from "path";
import { spawn } from "child_process";
import { prisma } from "db";
import { exitCode } from "process";

const RUN_LIMIT_MS = 5000;
const COMPILE_LIMIT_MS = 10000;
const MAX_OUTPUT = 100_000;

type languageConfig = {
  file: string;
  compile?: { cmd: string; args: string[] };
  run: { cmd: string; args: string[] };
};

const LANGUAGES: Record<string, languageConfig> = {
  js: {
    file: "Main.js",
    run: { cmd: "node", args: ["Main.js"] },
  },
  py: {
    file: "main.py",
    run: { cmd: "python3", args: ["main.py"] },
  },
  cpp: {
    file: "main.cpp",
    compile: { cmd: "g++", args: ["main.cpp", "-o", "main"] },
    run: { cmd: "./main", args: [] },
  },
  java: {
    file: "Main.java",
    compile: { cmd: "javac", args: ["Main.java"] },
    run: { cmd: "java", args: ["Main"] },
  },
};

type Job = { submissionId: string; code: string; language: string };

type RunResult = {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

function runProcess(
  cmd: string,
  args: string[],
  cwd: string,
  timedOutMs: number,
): Promise<RunResult> {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    let settled = false;

    const finish = (exitCode: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr, timedOut });
    };
    const resolvedCmd = cmd.startsWith("./") ? path.join(cwd, cmd) : cmd; // cpp requires extra since the compiled program is ./main a file inside submissions folder
    const child = spawn(resolvedCmd, args, { cwd }); //this returns process object  so await dont work

    const timer = setTimeout(() => {
      ((timedOut = true), child.kill("SIGKILL"));
    }, timedOutMs);

    child.stdout.on("data", (chunk) => {
      stdout = (stdout + chunk.toString()).slice(0, MAX_OUTPUT);
    });
    child.stderr.on("data", (chunk) => {
      stderr = (stderr + chunk.toString()).slice(0, MAX_OUTPUT);
    });
    child.on("error", (err) => {
      stderr += err.message;
      finish(null);
    });
    child.on("close", (exitCode) => finish(exitCode));
  });
}

async function setResult(
  submissionId: string,
  data: { status: string; output?: string; error?: string },
) {
  await prisma.submissions.update({
    where: { id: submissionId },
    data,
  });
}

async function processJob(job: Job) {
  const { submissionId, code, language } = job;

  if (!Object.prototype.hasOwnProperty.call(LANGUAGES, language)) {
    await setResult(submissionId, {
      status: "Failue",
      error: "Unsupported language",
    });
    return;
  }
  const config = LANGUAGES[language]!;

  const dir = path.join(__dirname, "code", submissionId);
  fs.mkdirSync(dir, { recursive: true });

  try {
    fs.writeFileSync(path.join(dir, config.file), code);
    if (config.compile) {
      const compiled = await runProcess(
        config.compile.cmd,
        config.compile.args,
        dir,
        COMPILE_LIMIT_MS,
      );
      if (compiled.timedOut || compiled.exitCode !== 0) {
        await setResult(submissionId, {
          status: "Failure",
          error: compiled.timedOut ? "Compilation timed out" : compiled.stderr,
        });
        return;
      }
    }
    const result = await runProcess(
      config.run.cmd,
      config.run.args,
      dir,
      RUN_LIMIT_MS,
    );
    if (result.timedOut) {
      await setResult(submissionId, {
        status: "TLE",
        output: result.stdout,
      });
    } else {
      await setResult(submissionId, {
        status: "Failure",
        output: result.stdout,
        error: result.stderr || `Exited with code ${result.exitCode}`,
      });
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const client = createClient();
client.on("error", (err) => console.log("Redis error:", err));

async function main() {
  await client.connect();
  console.log("worker started");

  while (true) {
    const raw = await client.rPop("problems");
    if (!raw) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    let job: Job | undefined;
    try {
      job = JSON.parse(raw) as Job;
      console.log("processing submission " + job.submissionId);
      await processJob(job);
    } catch (err) {
      console.log("job failed: ", err);
      if (job?.submissionId) {
        await setResult(job.submissionId, {
          status: "Failure",
          error: "Internal error",
        }).catch(() => {});
      }
    }
  }
}
main();
