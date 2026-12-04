
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';

@Component({
  selector: 'app-ai-studio',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './ai-studio.html',
  styleUrl: './ai-studio.scss',
})
export class AiStudio {
  selectedTool = 'AI Chat';
  selectedModel = 'Gemini AI';

  userMessage = '';
  aiResponse = '';
  isLoading = false;
  errorMessage = '';

  private apiUrl = 'https://manager-1-nhyh.onrender.com/api/ai/chat';

  constructor(private http: HttpClient) {}

  selectTool(tool: string) {
    this.selectedTool = tool;
  }

  sendMessage() {
    if (!this.userMessage.trim() || this.isLoading) {
      return;
    }

    const message = this.userMessage.trim();

    this.isLoading = true;
    this.errorMessage = '';
    this.aiResponse = '';

    this.http.post<any>(this.apiUrl, {
      message: message,
      tool: this.selectedTool,
      model: this.selectedModel
    }).subscribe({
      next: (response) => {
  console.log('AI RESPONSE:', response);

  this.aiResponse = response.reply;
  this.userMessage = '';
  this.isLoading = false;

  console.log('AI RESPONSE TEXT:', this.aiResponse);
},
      error: (error) => {
        this.errorMessage =
          error.error?.detail || 'Unable to connect to AI. Please try again.';
        this.isLoading = false;
      }
    });
  }
}
