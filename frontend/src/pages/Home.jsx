import React, { useContext, useEffect, useRef, useState } from "react";
import { userDataContext } from "../context/UserContext";
import { useNavigate } from "react-router-dom";
import { toWords } from "number-to-words";
import axios from "axios";
import aiImg from "../assets/assets/ai.gif";
import userImg from "../assets/assets/user.gif";
import { BiMenuAltRight } from "react-icons/bi";
import { RxCross1 } from "react-icons/rx";

const Home = () => {
  const { userData, setUserData, serverUrl, getGeminiResponse } =
    useContext(userDataContext);
  const navigate = useNavigate();

  const [listening, setListening] = useState(false);
  const [userText, setUserText] = useState("");
  const [aiText, setAiText] = useState("");
  const [ham, setHam] = useState(false);
  const recognitionRef = useRef(null);
  const synth = window.speechSynthesis;
  const isSpeakingRef = useRef(false);
  const isProcessingRef = useRef(false); // 👈 track processing state
  const silenceTimerRef = useRef(null); // 👈 track silence
  const finalTranscriptRef = useRef(""); // 👈 accumulate transcript

  // Log out
  const handleLogOut = async () => {
    try {
      await axios.get(`${serverUrl}/api/auth/logout`, {
        withCredentials: true,
      });
      setUserData(null);
      navigate("/signin");
    } catch (error) {
      setUserData(null);
      console.error(error);
    }
  };

  // Speak function
  const speak = (text) => {
    // Convert numbers to words first
    const convertedText = text.replace(/\d+/g, (num) => toWords(Number(num)));

    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(convertedText);
    utterance.lang = "en-US";
    utterance.pitch = 1;
    utterance.rate = 1;

    utterance.onstart = () => {
      isSpeakingRef.current = true;
      recognitionRef.current?.stop(); // 👈 stop listening while speaking
    };

    utterance.onend = () => {
      isSpeakingRef.current = false;
      // Wait a moment before restarting listening
      setTimeout(() => {
        if (!isProcessingRef.current) {
          recognitionRef.current?.start();
        }
      }, 500);
    };

    const setVoiceAndSpeak = () => {
      const voices = synth.getVoices();
      if (voices.length > 0) {
        utterance.voice =
          voices.find((v) => v.name.includes("Google")) || voices[0];
      }
      synth.speak(utterance);
    };

    if (synth.getVoices().length === 0) {
      synth.onvoiceschanged = setVoiceAndSpeak;
    } else {
      setVoiceAndSpeak();
    }
  };

  // Handle assistant actions
  const handleCommand = (data) => {
    const { type, userInput, response } = data;
    speak(response);

    if (type === "google-search") {
      window.open(
        `https://www.google.com/search?q=${encodeURIComponent(userInput)}`,
        "_blank"
      );
    } else if (type === "youtube-search" || type === "youtube-play") {
      window.open(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(
          userInput
        )}`,
        "_blank"
      );
    } else if (type === "instagram-open") {
      window.open("https://www.instagram.com/", "_blank");
    } else if (type === "facebook-open") {
      window.open("https://www.facebook.com/", "_blank");
    } else if (type === "calculator-open") {
      window.open("https://www.google.com/search?q=calculator", "_blank");
    } else if (type === "weather-show") {
      window.open("https://www.google.com/search?q=weather", "_blank");
    }
  };

  // Process user speech after a period of silence
  const processUserSpeech = async (transcript) => {
    if (isProcessingRef.current) return;
    
    isProcessingRef.current = true;
    setUserText(transcript);
    
    try {
      const data = await getGeminiResponse(transcript);
      console.log("🤖 Gemini Response:", data);
      handleCommand(data);
      setAiText(data.response);
    } catch (err) {
      console.error("Gemini call failed:", err);
    } finally {
      isProcessingRef.current = false;
      setUserText("");
      finalTranscriptRef.current = ""; // Reset accumulated transcript
    }
  };

  // Unlock speech (browser requirement)
  useEffect(() => {
    const unlockSpeech = () => {
      const silent = new SpeechSynthesisUtterance("unlock");
      silent.volume = 0;
      synth.speak(silent);
      window.removeEventListener("click", unlockSpeech);
    };
    window.addEventListener("click", unlockSpeech);

    const greeting = new SpeechSynthesisUtterance(
      `Hello ${userData.name}, what can I help you with?`
    );
    greeting.lang = "hi-IN";
    greeting.onend = () => {
      // Start listening after greeting
      if (recognitionRef.current && !isSpeakingRef.current) {
        setTimeout(() => {
          recognitionRef.current.start();
        }, 500);
      }
    };
    window.speechSynthesis.speak(greeting);

    return () => {
      window.removeEventListener("click", unlockSpeech);
    };
  }, [userData.name]);

  // Recognition setup
  useEffect(() => {
    const SpeechRecognition =
      window.SpeechRecognition || window.webkitSpeechRecognition;
    
    if (!SpeechRecognition) {
      console.error("Speech recognition not supported in this browser");
      return;
    }
    
    const recognition = new SpeechRecognition();
    recognition.lang = "en-US";
    recognition.continuous = true; // Keep listening continuously
    recognition.interimResults = true; // Get interim results

    recognitionRef.current = recognition;

    recognition.onstart = () => {
      console.log("🎤 Listening...");
      setListening(true);
      finalTranscriptRef.current = ""; // Reset when starting
    };

    recognition.onend = () => {
      console.log("🛑 Stopped listening");
      setListening(false);

      // If we were in the middle of processing, don't restart automatically
      if (!isProcessingRef.current && !isSpeakingRef.current) {
        setTimeout(() => {
          recognition.start();
        }, 800);
      }
    };

    recognition.onresult = (event) => {
      let interimTranscript = "";
      let finalTranscript = "";

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += transcript + " ";
        } else {
          interimTranscript += transcript;
        }
      }

      // Update UI with interim results
      if (interimTranscript) {
        setUserText(interimTranscript);
      }

      // If we have final results, accumulate them
      if (finalTranscript) {
        finalTranscriptRef.current += finalTranscript;
        setUserText(finalTranscriptRef.current);
        
        // Clear any existing timer
        if (silenceTimerRef.current) {
          clearTimeout(silenceTimerRef.current);
        }
        
        // Set a timer to process the speech after a period of silence
        silenceTimerRef.current = setTimeout(() => {
          const fullTranscript = finalTranscriptRef.current.trim();
          
          // Check if assistant name is mentioned
          if (
            fullTranscript &&
            fullTranscript.toLowerCase().includes(userData.assistantName.toLowerCase())
          ) {
            processUserSpeech(fullTranscript);
          }
        }, 1000); // Wait 1 second after last speech
      }
    };

    recognition.onerror = (event) => {
      console.error("Speech recognition error", event.error);
      if (event.error === "no-speech") {
        // This is normal, just restart listening
        setTimeout(() => {
          if (!isProcessingRef.current && !isSpeakingRef.current) {
            recognition.start();
          }
        }, 500);
      }
    };

    // Start recognition after a short delay
    const startRecognition = setTimeout(() => {
      if (!isSpeakingRef.current) {
        recognition.start();
      }
    }, 800);

    return () => {
      clearTimeout(startRecognition);
      if (silenceTimerRef.current) {
        clearTimeout(silenceTimerRef.current);
      }
      recognition.stop();
    };
  }, [userData, getGeminiResponse]);

  // ... rest of your JSX code remains the same
  return (
    <div className="p-[20px] w-full h-[100vh] bg-gradient-to-t from-[black] to-[#02023d] flex justify-center items-center flex-col gap-[15px] relative">
      
      <BiMenuAltRight className=" lg:hidden absolute top-5 right-5 text-white text-4xl cursor-pointer" 
      onClick={()=>setHam(!ham)} />
      <div className={`absolute top-0 w-full h-full
      bg-[#00000053] backdrop-blur-lg flex flex-col gap-5 p-[20px] items-start ${ham?'translate-x-0':'translate-x-full'} transition-transform duration-400 ease-in-out`}>
      
      <RxCross1 className="text-white text-4xl absolute top-5 right-5 cursor-pointer" onClick={()=>setHam(!ham)} />
      <button
        className=" min-w-[150px] h-[60px] font-semibold   bg-[blue] text-white rounded-full text-[19px]"
        onClick={handleLogOut}
      >
        Log Out
      </button>
      <button
        className=" min-w-[150px] h-[60px] font-semibold bg-[blue] text-white rounded-full text-[19px] px-[20px] py-[10px]"
        onClick={() => navigate("/customize")}
      >
        Customize
      </button>
      <div className="w-full h-[2px] bg-gray-400"></div>
      <h1 className="text-white font-semibold text-[19px]">History</h1>
      <div className="w-full h-[60%] overflow-auto flex flex-col gap-[20px]">
        {
          userData?.history.map((item, index) => (
            <div key={index} className="bg-[#ffffff0f] p-[10px] rounded-2xl">
              <p className="text-[white] font-semibold"> {item}</p>
            </div>
          ))
        }
      </div>
      </div>
      <button
        className="hidden lg:block min-w-[150px] h-[60px] font-semibold absolute top-[20px] right-[20px] bg-[blue] text-white rounded-full text-[19px]"
        onClick={handleLogOut}
      >
        Log Out
      </button>
      <button
        className="hidden lg:block min-w-[150px] h-[60px] font-semibold bg-[blue] text-white absolute top-[100px] right-[20px] rounded-full text-[19px] px-[20px] py-[10px]"
        onClick={() => navigate("/customize")}
      >
        Customize
      </button>
      <div className="w-[300px] h-[400px] flex justify-center items-center overflow-hidden rounded-4xl shadow-lg">
        <img
          src={userData?.assistantImage}
          alt=""
          className="h-full object-cover"
        />
      </div>
      <h1 className="text-white text-[18px] font-semibold">
        I'm {userData?.assistantName}
      </h1>
      {!aiText && <img src={userImg} alt="User" className="w-[200px]" />}
      {aiText && <img src={aiImg} alt="User" className="w-[200px]" />}
      <h1 className="text-[white] text-[18px] font-semibold text-wrap max-w-[80%] text-center">
        {userText || aiText || ""}
      </h1>
      <p className="text-gray-300 text-sm mt-2">
        {listening ? "🎧 Listening..." : "⏸️ Idle"}
      </p>
    </div>
  );
};

export default Home;