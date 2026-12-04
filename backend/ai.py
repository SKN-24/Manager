
import os

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from google import genai
from groq import Groq

router = APIRouter(prefix="/api/ai", tags=["AI Studio"])

gemini_key = os.getenv("GEMINI_API_KEY")
groq_key = os.getenv("GROQ_API_KEY")

gemini_client = genai.Client(api_key=gemini_key) if gemini_key else None
groq_client = Groq(api_key=groq_key) if groq_key else None


class AIChatRequest(BaseModel):
    message: str
    tool: str = "AI Chat"
    model: str = "Gemini AI"


@router.post("/chat")
async def ai_chat(request: AIChatRequest):

    prompt = f"""
You are Software Manager AI, an intelligent assistant
inside a Software Manager project management application.

Selected tool: {request.tool}

User message:
{request.message}

Provide a helpful, clear, and accurate response.
"""

    try:

        if request.model == "Gemini AI":

            if not gemini_client:
                raise HTTPException(
                    status_code=500,
                    detail="Gemini API key is not configured"
                )

            response = gemini_client.models.generate_content(
                model="gemini-3.5-flash-lite",
                contents=prompt
            )

            reply = response.text

        elif request.model == "Groq AI":

            if not groq_client:
                raise HTTPException(
                    status_code=500,
                    detail="Groq API key is not configured"
                )

            response = groq_client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                messages=[
                    {
                        "role": "user",
                        "content": prompt
                    }
                ]
            )

            reply = response.choices[0].message.content

        else:
            raise HTTPException(
                status_code=400,
                detail="Invalid AI model selected"
            )

        return {
            "success": True,
            "model": request.model,
            "tool": request.tool,
            "reply": reply
        }

    except HTTPException:
        raise

    except Exception as error:
        raise HTTPException(
            status_code=500,
            detail=f"AI request failed: {str(error)}"
        )
