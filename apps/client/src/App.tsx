import { useRef, useState } from "react";
import "./App.css";
import axios from "axios";

const BACKEND_URL = "http://localhost:4001";

function App() {
  const textAreaRef = useRef<HTMLTextAreaElement>(null);
  const [output, setOutput] = useState("");
  const [status, setStatus] = useState("");
  const [selectedLang, setSelectedLang] = useState("cpp");

  async function pollBackend(submissionId: string) {
    const response = await axios.get(
      `${BACKEND_URL}/submission/${submissionId}`,
    );
    if (response.data.submission.status !== "Processing") {
      setStatus(response.data.submission.status);
      setOutput(response.data.submission.output);
    } else {
      //add exponential backoff
      await new Promise((r) => setTimeout(r, 3000));
      pollBackend(submissionId);
    }
  }
  return (
    <div className="h-screen w-screen flex m-4">
      <div className="flex-1 h-screen">
        <div className="flex justify-between">
          <div>
            <button onClick={() => setSelectedLang("cpp")}>CPP</button>
            <button onClick={() => setSelectedLang("js")}>JS</button>
            <button onClick={() => setSelectedLang("py")}>Python</button>
          </div>
          <div>
            <button
              onClick={async () => {
                setStatus("Processing");
                setOutput("");

                const response = await axios.post(`${BACKEND_URL}/submission`, {
                  code: textAreaRef.current!.value,
                  language: selectedLang,
                });

                pollBackend(response.data.id);
              }}
            >
              Submit
            </button>
          </div>
        </div>
        <textarea
          id="text"
          ref={textAreaRef}
          className="h-screen w-full border rounded m-4 p-4"
          rows={500}
        ></textarea>
      </div>
      <div className="flex-1 h-screen bg-green-300">
        <div>{status}</div>
        <div>{output}</div>
      </div>
    </div>
  );
}

export default App;
