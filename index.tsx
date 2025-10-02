import { GoogleGenAI, Type, Chat } from "@google/genai";
import { marked } from "https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js";
import * as pdfjsLib from 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.3.136/pdf.min.mjs';
import AuthPanel from "./AuthPanel";

// Declare html2canvas for TypeScript since it's loaded from a script tag
declare const html2canvas: any;

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.3.136/pdf.worker.min.mjs`;

<AuthPanel />
async function extractTextFromPdf(file: File): Promise<string> {
    try {
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer, disableFontFace: true }).promise;
        let fullText = '';

        for (let i = 1; i <= pdf.numPages; i++) {
            const page = await pdf.getPage(i);
            const textContent = await page.getTextContent({ normalizeWhitespace: true });
            
            if (!textContent.items.length) {
                continue;
            }

            let lastY: number | undefined;
            let textLine = '';
            const pageLines: string[] = [];

            for (const item of textContent.items) {
                if ('str' in item && item.str.trim().length > 0) {
                    const currentY = 'transform' in item ? item.transform[5] : undefined;
                    
                    if (lastY !== undefined && currentY !== undefined && Math.abs(lastY - currentY) > 1) { 
                        pageLines.push(textLine);
                        textLine = '';
                    }
                    textLine += item.str + ' ';
                    lastY = currentY;
                }
            }
            if (textLine.trim().length > 0) {
                pageLines.push(textLine);
            }

            fullText += pageLines.map(line => line.trim()).join('\n') + '\n\n';
        }
        return fullText.trim();
    } catch (error) {
        console.error("Failed to process PDF:", error);
        let message = "An error occurred during PDF processing.";
        if (error && typeof error === 'object' && 'name' in error) {
             switch (error.name) {
                case 'PasswordException':
                    message = "Could not open PDF. The file is password-protected.";
                    break;
                case 'InvalidPDFException':
                    message = "The uploaded file is not a valid PDF. Please try a different file.";
                    break;
                case 'MissingPDFException':
                     message = "Could not find the PDF file.";
                     break;
                default:
                    message = "Could not extract text from this PDF. It may be an image-only PDF, corrupted, or have a complex layout.";
            }
        }
        throw new Error(message);
    }
}

function createSkillsVisualization(skills: string[]): string {
    if (!skills || skills.length === 0) {
        return '';
    }

    const skillTags = skills.map(skill => 
        `<span class="skill-tag" data-skill="${skill.replace(/"/g, '&quot;')}">${skill}</span>`
    ).join('');

    return `
        <div class="skills-visualization">
            <h4>Identified Skills Cloud</h4>
            <div class="skills-cloud">
                ${skillTags}
            </div>
        </div>
    `;
}

async function extractSkillsFromJobDescription(jobDescription: string, ai: GoogleGenAI): Promise<string[]> {
    if (!jobDescription.trim()) {
        return [];
    }
    try {
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: `Extract the key skills from the following job description. Return only a JSON array of strings. Example: ["JavaScript", "React", "Project Management"]. Job Description: ${jobDescription}`,
            config: {
                responseMimeType: 'application/json',
                responseSchema: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING }
                }
            }
        });
        const skills = JSON.parse(response.text);
        return Array.isArray(skills) ? skills : [];
    } catch(e) {
        console.error("Could not extract skills from JD, returning empty array:", e);
        return []; // Fail gracefully if skill extraction fails
    }
}

interface RoadmapData {
    title: string;
    milestones: {
        topic: string;
        subtopics: string[];
    }[];
}

function displayRoadmap(data: RoadmapData, container: HTMLElement) {
    container.innerHTML = ''; // Clear previous content

    const roadmapContainer = document.createElement('div');
    roadmapContainer.className = 'roadmap-container';

    const title = document.createElement('h2');
    title.className = 'roadmap-title';
    title.textContent = data.title;
    roadmapContainer.appendChild(title);

    const timeline = document.createElement('div');
    timeline.className = 'roadmap-timeline';
    
    data.milestones.forEach((milestone, index) => {
        const node = document.createElement('div');
        node.className = `milestone-node ${index % 2 === 0 ? 'left' : 'right'}`;

        const content = document.createElement('div');
        content.className = 'milestone-content';
        
        const topic = document.createElement('h3');
        topic.className = 'milestone-title';
        topic.textContent = milestone.topic;
        content.appendChild(topic);

        const subtopicsList = document.createElement('ul');
        subtopicsList.className = 'milestone-subtopics';

        milestone.subtopics.forEach(subtopicText => {
            const subtopicItem = document.createElement('li');
            subtopicItem.className = 'milestone-subtopic';
            subtopicItem.textContent = subtopicText;
            subtopicsList.appendChild(subtopicItem);
        });

        content.appendChild(subtopicsList);
        node.appendChild(content);
        timeline.appendChild(node);
    });

    roadmapContainer.appendChild(timeline);
    container.appendChild(roadmapContainer);
}


document.addEventListener('DOMContentLoaded', () => {
    // --- STATE ---
    let extractedResumeData: Record<string, any> | null = null;
    let assessmentChat: Chat | null = null;

    // --- API KEY MANAGEMENT ---
    const apiKeySection = document.getElementById('api-key-section') as HTMLDivElement;
    const apiKeyStatus = document.getElementById('api-key-status') as HTMLDivElement;
    const apiKeyInput = document.getElementById('api-key-input') as HTMLInputElement;
    const saveApiKeyButton = document.getElementById('save-api-key-button') as HTMLButtonElement;
    const editApiKeyButton = document.getElementById('edit-api-key-button') as HTMLButtonElement;
    
    const analyzeButton = document.getElementById('analyze-button') as HTMLButtonElement;
    const coachSendButton = document.getElementById('coach-send-button') as HTMLButtonElement;
    const coachChatInput = document.getElementById('coach-chat-input') as HTMLInputElement;
    const getAssessmentButton = document.getElementById('get-assessment-button') as HTMLButtonElement;
    const jobSearchButton = document.getElementById('job-search-button') as HTMLButtonElement;
    const generateRoadmapButton = document.getElementById('generate-roadmap-button') as HTMLButtonElement;
    
    const actionableElements = [
        analyzeButton,
        coachSendButton,
        coachChatInput,
        getAssessmentButton,
        jobSearchButton,
        generateRoadmapButton,
        document.getElementById('resume-upload') as HTMLInputElement,
        document.getElementById('job-description-input') as HTMLTextAreaElement,
        document.getElementById('coach-chat-input') as HTMLInputElement,
        document.getElementById('assessment-form') as HTMLFormElement,
        document.getElementById('keywords-input') as HTMLInputElement,
        document.getElementById('location-input') as HTMLInputElement,
        document.getElementById('career-goal-input') as HTMLInputElement,
    ];

    const updateApiKeyUI = () => {
        const hasKey = !!sessionStorage.getItem('GEMINI_API_KEY');
        
        apiKeySection.style.display = hasKey ? 'none' : 'flex';
        apiKeyStatus.style.display = hasKey ? 'block' : 'none';
        
        actionableElements.forEach(el => {
            if (el) {
                if (el instanceof HTMLFormElement) {
                    const formElements = el.elements;
                    for (let i = 0; i < formElements.length; i++) {
                        const formItem = formElements[i];
                        if (
                            formItem instanceof HTMLInputElement ||
                            formItem instanceof HTMLButtonElement ||
                            formItem instanceof HTMLSelectElement ||
                            formItem instanceof HTMLTextAreaElement
                        ) {
                            formItem.disabled = !hasKey;
                        }
                    }
                } else if (
                    el instanceof HTMLButtonElement ||
                    el instanceof HTMLInputElement ||
                    el instanceof HTMLTextAreaElement
                ) {
                    el.disabled = !hasKey;
                }

                const tooltip = 'Please set your API key to use this feature.';
                if (el instanceof HTMLButtonElement) {
                    el.title = hasKey ? '' : tooltip;
                } else if (el.id === 'coach-chat-input') {
                    (el as HTMLInputElement).placeholder = hasKey 
                        ? "Tell the coach about your goals..."
                        : "Please set your API key to use the coach.";
                }
            }
        });
    };
    
    function getGenAIClient(): GoogleGenAI {
        const apiKey = sessionStorage.getItem('GEMINI_API_KEY');
        if (!apiKey) {
            throw new Error("API Key not found. Please set your Gemini API key above.");
        }
        return new GoogleGenAI({ apiKey });
    }

    function handleApiError(error: unknown, outputElement: HTMLElement) {
        console.error(error);
        let errorMessage = 'An unknown error occurred. Please check the console for details.';
        if (error instanceof Error) {
            errorMessage = error.message;
    
            if (errorMessage.toLowerCase().includes("api key not valid") || errorMessage.includes("400")) {
                sessionStorage.removeItem('GEMINI_API_KEY');
                updateApiKeyUI();
                errorMessage = "Your API key seems to be invalid. Please enter a valid key and try again.";
            }
        }
        outputElement.innerHTML = `<p class="error">${errorMessage}</p>`;
    }

    saveApiKeyButton.addEventListener('click', () => {
        const key = apiKeyInput.value.trim();
        if (key) {
            sessionStorage.setItem('GEMINI_API_KEY', key);
            apiKeyInput.value = '';
            updateApiKeyUI();
        }
    });

    editApiKeyButton.addEventListener('click', () => {
        sessionStorage.removeItem('GEMINI_API_KEY');
        updateApiKeyUI();
    });

    updateApiKeyUI();

    // --- TAB SWITCHING ---
    const tabs = document.querySelectorAll('.tab-link');
    const tabContents = document.querySelectorAll('.tab-content');

    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            const tabId = tab.getAttribute('data-tab');

            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            tabContents.forEach(content => {
                content.classList.remove('active');
                if (content.id === tabId) {
                    content.classList.add('active');
                }
            });
        });
    });

    // --- RESUME ANALYSER ---
    const resumeUpload = document.getElementById('resume-upload') as HTMLInputElement;
    const fileNameDisplay = document.getElementById('file-name') as HTMLSpanElement;
    const jobDescriptionInput = document.getElementById('job-description-input') as HTMLTextAreaElement;
    const analyzerOutput = document.getElementById('analyzer-output') as HTMLDivElement;
    const analyzerLoader = document.getElementById('analyzer-loader') as HTMLDivElement;
    const analyzerActions = document.getElementById('analyzer-actions') as HTMLDivElement;
    const saveDataButton = document.getElementById('save-data-button') as HTMLButtonElement;

    resumeUpload.addEventListener('change', () => {
        if (resumeUpload.files && resumeUpload.files.length > 0) {
            fileNameDisplay.textContent = resumeUpload.files[0].name;
        } else {
            fileNameDisplay.textContent = 'No file chosen';
        }
    });

    analyzeButton.addEventListener('click', async () => {
        const resumeFile = resumeUpload.files?.[0];
        const jobDescription = jobDescriptionInput.value;

        if (!resumeFile) {
            analyzerOutput.innerHTML = '<p class="error">Please upload your resume in PDF format.</p>';
            return;
        }

        if (!jobDescription.trim()) {
            analyzerOutput.innerHTML = '<p class="error">Please provide a target job description.</p>';
            return;
        }

        analyzerLoader.style.display = 'flex';
        analyzerOutput.innerHTML = '';
        analyzerActions.style.display = 'none';
        analyzeButton.disabled = true;
        extractedResumeData = null;


        try {
            const ai = getGenAIClient();
            
            const jobSkillsPromise = extractSkillsFromJobDescription(jobDescription, ai);

            const resume = await extractTextFromPdf(resumeFile);
            const prompt = `
                Perform a two-step analysis of the following resume against the provided job description.

                **Step 1: Extract Resume Data as JSON**
                First, parse the resume and extract the following information into a single JSON object. 
                Present this JSON inside a fenced code block with the language identifier 'json-data'. This block should be the VERY FIRST thing in your response.
                The JSON object must have these keys: "skills", "workExperience", "education".
                - "skills" should be an array of strings.
                - "workExperience" should be an array of objects, each with "company", "title", and "duration" keys.
                - "education" should be an array of objects, each with "institution", "degree", and "graduationDate" keys.
                
                Example:
                \`\`\`json-data
                {
                  "skills": ["JavaScript", "Python", "Project Management"],
                  "workExperience": [{"company": "Tech Corp", "title": "Software Engineer", "duration": "Jan 2020 - Present"}],
                  "education": [{"institution": "State University", "degree": "B.S. in Computer Science", "graduationDate": "May 2019"}]
                }
                \`\`\`

                **Step 2: Generate Analysis Based on Extracted Data**
                AFTER the JSON block, generate a detailed report in standard Markdown format. Use ONLY the data you just extracted for the analysis.

                ### Overall Fit Score
                - Provide a percentage score indicating how well the extracted resume details match the job description.
                - Briefly justify the score based on the comparison.

                ### Strengths
                - Based on the extracted skills and work experience, create a bulleted list of the strongest alignments with the job description. Be specific.

                ### Skill Gaps & Areas for Improvement
                - Compare the extracted skills list directly against the skills required in the job description. List the specific skills that are missing.
                - Identify which parts of the extracted work experience are least relevant and suggest how to tailor the descriptions to better match the job's requirements.

                ### Keyword Optimization
                - Analyze the job description for crucial keywords. Cross-reference these with the extracted skills and experience, and list important keywords that are underrepresented.

                ### Personalized Career Roadmap
                - **Essential Skills to Acquire:** Based on the identified skill gaps, list critical skills the candidate must learn for this role.
                - **Supplementary Skills to Develop:** List skills that would provide a long-term advantage for career growth in this field.
                - **Potential 5-Year Career Progression:** A sample career path (e.g., Job Title -> Next Title -> Senior Title) based on the target role.
                - **Recommended Training/Certifications:** A bulleted list of specific recommendations. For each recommendation, provide the course name, a plausible provider (like "Coursera", "Udemy", "edX"), and a direct search URL. Format each recommendation as a Markdown link like this: \`[Course Name (Provider)](https://www.coursera.org/search?q=Course+Name)\`.

                ---

                **Resume:**
                ${resume}

                ---

                **Job Description:**
                ${jobDescription}
            `;

            const response = await ai.models.generateContentStream({
                model: 'gemini-2.5-flash',
                contents: prompt,
            });

            let buffer = '';
            for await (const chunk of response) {
                buffer += chunk.text;
                const cleanedForStreaming = buffer.replace(/```json-data[\s\S]*?```/, '<p><em>Extracting resume data...</em></p>');
                analyzerOutput.innerHTML = marked(cleanedForStreaming) as string;
            }
            
            const jobSkills = await jobSkillsPromise;

            const jsonRegex = /```json-data\s*([\s\S]*?)\s*```/;
            const match = buffer.match(jsonRegex);

            if (match && match[1]) {
                try {
                    extractedResumeData = JSON.parse(match[1]);
                    const cleanedBuffer = buffer.replace(jsonRegex, ''); 
                    analyzerOutput.innerHTML = marked(cleanedBuffer, { breaks: true }) as string;
                    
                    if (extractedResumeData && extractedResumeData.skills && Array.isArray(extractedResumeData.skills)) {
                        const skillsHtml = createSkillsVisualization(extractedResumeData.skills);
                        const visualizationContainer = document.createElement('div');
                        visualizationContainer.innerHTML = skillsHtml;

                        const headers = analyzerOutput.querySelectorAll('h3');
                        let scoreHeaderElement: HTMLElement | null = null;
                        headers.forEach(h => {
                            if (h.textContent?.includes('Overall Fit Score')) {
                                scoreHeaderElement = h;
                            }
                        });
                        
                        const skillVizElement = visualizationContainer.firstElementChild;

                        if (scoreHeaderElement && skillVizElement) {
                            const justificationElement = scoreHeaderElement.nextElementSibling;
                            if (justificationElement) {
                                justificationElement.insertAdjacentElement('afterend', skillVizElement);
                            } else {
                                scoreHeaderElement.insertAdjacentElement('afterend', skillVizElement);
                            }
                        } else if (skillVizElement) {
                            analyzerOutput.prepend(skillVizElement);
                        }

                        // --- Interactive Skills Logic ---
                        let currentActiveSkill: HTMLElement | null = null;
                        
                        const unhighlightAll = (container: HTMLElement) => {
                            container.querySelectorAll('mark.skill-highlight').forEach(mark => {
                                const parent = mark.parentNode;
                                if (parent) {
                                    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
                                    parent.normalize();
                                }
                            });
                        };

                        const escapeRegExp = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

                        const highlightText = (skill: string, container: HTMLElement) => {
                            const regex = new RegExp(`\\b(${escapeRegExp(skill)})\\b`, 'gi');
                            const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
                            const nodes: Node[] = [];
                            let currentNode;
                            while(currentNode = walker.nextNode()) {
                                if (currentNode.parentElement && !['SCRIPT', 'STYLE', 'MARK'].includes(currentNode.parentElement.tagName.toUpperCase())) {
                                    nodes.push(currentNode);
                                }
                            }

                            nodes.forEach(node => {
                                const textContent = node.textContent;
                                if (!textContent || !textContent.match(regex)) return;

                                const parent = node.parentNode;
                                if (!parent) return;

                                const parts = textContent.split(regex);
                                if (parts.length <= 1) return;

                                const fragment = document.createDocumentFragment();

                                for (let i = 0; i < parts.length; i++) {
                                    const partText = parts[i];
                                    if (i % 2 === 1) { 
                                        const mark = document.createElement('mark');
                                        mark.className = 'skill-highlight';
                                        mark.textContent = partText;
                                        fragment.appendChild(mark);
                                    } else if (partText) { 
                                        fragment.appendChild(document.createTextNode(partText));
                                    }
                                }
                                parent.replaceChild(fragment, node);
                            });
                        };

                        const skillsCloud = analyzerOutput.querySelector('.skills-cloud');
                        if (skillsCloud) {
                             skillsCloud.addEventListener('click', (event) => {
                                const target = event.target as HTMLElement;
                                if (!target.classList.contains('skill-tag')) return;

                                const skill = target.dataset.skill;
                                if (!skill) return;

                                unhighlightAll(analyzerOutput);
                                
                                if (currentActiveSkill === target) {
                                    target.classList.remove('active');
                                    currentActiveSkill = null;
                                } else {
                                    if (currentActiveSkill) {
                                        currentActiveSkill.classList.remove('active');
                                    }
                                    highlightText(skill, analyzerOutput);
                                    target.classList.add('active');
                                    currentActiveSkill = target;
                                }
                            });

                            // --- Tooltip Logic ---
                            skillsCloud.addEventListener('mouseover', (event) => {
                                const target = event.target as HTMLElement;
                                if (!target.classList.contains('skill-tag')) return;

                                const currentSkill = target.dataset.skill;
                                if (!currentSkill) return;

                                const resumeSkills = extractedResumeData?.skills || [];
                                const allSkills = [...new Set([...resumeSkills, ...jobSkills])];
                                
                                const relatedSkills = allSkills
                                    .filter(s => s.toLowerCase() !== currentSkill.toLowerCase())
                                    .slice(0, 5);

                                if (relatedSkills.length === 0) return;

                                const tooltip = document.createElement('div');
                                tooltip.className = 'skill-tooltip';
                                tooltip.innerHTML = `
                                    <h5>Related Skills</h5>
                                    <ul>
                                        ${relatedSkills.map(s => `<li>${s}</li>`).join('')}
                                    </ul>
                                `;
                                document.body.appendChild(tooltip);
                                
                                const targetRect = target.getBoundingClientRect();
                                tooltip.style.left = `${targetRect.left + targetRect.width / 2 - tooltip.offsetWidth / 2}px`;
                                tooltip.style.top = `${targetRect.bottom + window.scrollY + 8}px`;
                            });

                            skillsCloud.addEventListener('mouseout', (event) => {
                                const target = event.target as HTMLElement;
                                if (!target.classList.contains('skill-tag')) return;
                                
                                const existingTooltip = document.querySelector('.skill-tooltip');
                                if (existingTooltip) {
                                    existingTooltip.remove();
                                }
                            });
                        }
                    }

                    analyzerActions.style.display = 'block'; 
                } catch (e) {
                    console.error("Failed to parse extracted JSON:", e);
                    extractedResumeData = null;
                    analyzerOutput.innerHTML = marked(buffer, { breaks: true }) as string; 
                }
            } else {
                 analyzerOutput.innerHTML = marked(buffer, { breaks: true }) as string;
            }


        } catch (error) {
            handleApiError(error, analyzerOutput);
        } finally {
            analyzerLoader.style.display = 'none';
            analyzeButton.disabled = false;
        }
    });

    saveDataButton.addEventListener('click', () => {
        if (extractedResumeData) {
            try {
                localStorage.setItem('resumeData', JSON.stringify(extractedResumeData));
                saveDataButton.textContent = 'Data Saved!';
                saveDataButton.disabled = true;
                setTimeout(() => {
                    saveDataButton.innerHTML = '<i class="fas fa-save"></i> Save Extracted Data';
                    saveDataButton.disabled = false;
                }, 3000);
            } catch (e) {
                console.error("Failed to save data to localStorage:", e);
                saveDataButton.textContent = 'Save Failed!';
            }
        }
    });


    // --- AI CAREER COACH (CHAT-BASED) ---
    const coachChatContainer = document.getElementById('coach-chat-container') as HTMLDivElement;
    const coachChatForm = document.getElementById('coach-chat-form') as HTMLFormElement;
    const coachLoader = document.getElementById('coach-loader') as HTMLDivElement;

    const addChatMessage = (message: string, sender: 'ai' | 'user') => {
        const messageElement = document.createElement('div');
        messageElement.className = `chat-message ${sender}-message`;
        messageElement.innerHTML = marked(message, { breaks: true }) as string;
        coachChatContainer.appendChild(messageElement);
        coachChatContainer.scrollTop = coachChatContainer.scrollHeight;
        return messageElement;
    };

    coachChatForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const userInput = coachChatInput.value.trim();
        if (!userInput) return;

        addChatMessage(userInput, 'user');
        coachChatInput.value = '';
        coachLoader.style.display = 'flex';
        coachSendButton.disabled = true;

        try {
            const ai = getGenAIClient();
            if (!assessmentChat) {
                const resumeContext = localStorage.getItem('resumeData');
                const systemInstruction = `
                    You are an expert AI Career Coach. Your goal is to have a conversation with the user to help them figure out their career path.
                    ${resumeContext ? `The user has uploaded a resume. Here is the extracted data: ${resumeContext}. Use this data to ask informed and personalized questions.` : ''}
                    Start by asking clarifying questions about their goals. Ask one question at a time.
                    Once you feel you have enough information (after at least 3-4 questions), provide a detailed analysis.
                    End your final analysis with the exact token "[ANALYSIS_COMPLETE]".
                `;

                assessmentChat = ai.chats.create({
                    model: 'gemini-2.5-flash',
                    config: { systemInstruction }
                });
            }

            const response = await assessmentChat.sendMessageStream({ message: userInput });
            const aiMessageElement = addChatMessage('', 'ai');
            let buffer = '';
            for await (const chunk of response) {
                buffer += chunk.text;
                aiMessageElement.innerHTML = marked(buffer + '▋', { breaks: true }) as string;
            }
             aiMessageElement.innerHTML = marked(buffer, { breaks: true }) as string;

        } catch (error) {
            handleApiError(error, addChatMessage('', 'ai'));
        } finally {
            coachLoader.style.display = 'none';
            coachSendButton.disabled = false;
        }
    });

    // --- CAREER ASSESSMENT (QUESTIONNAIRE) ---
    const assessmentForm = document.getElementById('assessment-form') as HTMLFormElement;
    const assessmentLoader = document.getElementById('assessment-loader') as HTMLDivElement;
    const assessmentOutput = document.getElementById('assessment-output') as HTMLDivElement;

    const displayAssessmentResults = (data: any) => {
        assessmentOutput.innerHTML = '';
        data.recommendations.forEach((rec: any) => {
            const card = document.createElement('div');
            card.className = 'recommendation-card';

            let coursesHtml = rec.courses.map((course: { courseName: string; provider: string; url: string; }) => 
                `<li><a href="${course.url}" target="_blank" rel="noopener noreferrer">${course.courseName}</a> <span class="course-provider">(${course.provider})</span></li>`
            ).join('');
            
            let jobsHtml = rec.sampleJobs.map((job: any) => `
                <div class="job-card">
                    <h3>${job.title}</h3>
                    <div class="job-meta">
                        <div class="job-meta-item"><i class="fas fa-building"></i> ${job.company}</div>
                        <div class="job-meta-item"><i class="fas fa-map-marker-alt"></i> ${job.location}</div>
                    </div>
                    <div class="job-description"><p>${job.summary}</p></div>
                </div>
            `).join('');

            card.innerHTML = `
                <h3>${rec.career}</h3>
                <p>${rec.justification}</p>
                <h4>Recommended Courses & Certifications</h4>
                <ul>${coursesHtml}</ul>
                <h4>Sample Job Postings</h4>
                ${jobsHtml}
            `;
            assessmentOutput.appendChild(card);
        });
    }

    getAssessmentButton.addEventListener('click', async () => {
        assessmentLoader.style.display = 'flex';
        assessmentOutput.innerHTML = '';
        getAssessmentButton.disabled = true;

        const answers = {
            interest: (document.getElementById('q-interest') as HTMLSelectElement).value,
            skill: (document.getElementById('q-skill') as HTMLSelectElement).value,
            environment: (document.getElementById('q-environment') as HTMLSelectElement).value,
            value: (document.getElementById('q-value') as HTMLSelectElement).value,
        };

        const resumeContext = localStorage.getItem('resumeData');

        const prompt = `
            Act as a career counselor. Based on the user's answers to the questionnaire and their resume data (if available), provide 3 personalized career recommendations.
            
            **User's Answers:**
            - Most appealing activity: ${answers.interest}
            - Strongest skill: ${answers.skill}
            - Preferred environment: ${answers.environment}
            - Most important value: ${answers.value}

            ${resumeContext ? `**User's Resume Data:**\n${resumeContext}` : ''}

            For each recommendation, provide:
            1.  The name of the career path.
            2.  A detailed justification explaining why it's a good fit.
            3.  A list of 3-4 specific courses. For each course, include a "courseName", a "provider" (like "Coursera" or "Udemy"), and a realistic search "url" for that course on the provider's website.
            4.  Two sample job postings (fictional but realistic) for that role, including a title, company, location, and a brief summary.
        `;

        try {
            const ai = getGenAIClient();
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: prompt,
                config: {
                    responseMimeType: 'application/json',
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            recommendations: {
                                type: Type.ARRAY,
                                items: {
                                    type: Type.OBJECT,
                                    properties: {
                                        career: { type: Type.STRING },
                                        justification: { type: Type.STRING },
                                        courses: {
                                            type: Type.ARRAY,
                                            items: {
                                                type: Type.OBJECT,
                                                properties: {
                                                    courseName: { type: Type.STRING },
                                                    provider: { type: Type.STRING },
                                                    url: { type: Type.STRING }
                                                },
                                                required: ['courseName', 'provider', 'url']
                                            }
                                        },
                                        sampleJobs: {
                                            type: Type.ARRAY,
                                            items: {
                                                type: Type.OBJECT,
                                                properties: {
                                                    title: { type: Type.STRING },
                                                    company: { type: Type.STRING },
                                                    location: { type: Type.STRING },
                                                    summary: { type: Type.STRING },
                                                },
                                                required: ['title', 'company', 'location', 'summary']
                                            }
                                        }
                                    },
                                    required: ['career', 'justification', 'courses', 'sampleJobs']
                                }
                            }
                        },
                        required: ['recommendations']
                    }
                }
            });
            
            const results = JSON.parse(response.text);
            displayAssessmentResults(results);

        } catch (error) {
            handleApiError(error, assessmentOutput);
        } finally {
            assessmentLoader.style.display = 'none';
            getAssessmentButton.disabled = false;
        }
    });


    // --- JOB SEARCH ---
    const jobSearchLoader = document.getElementById('job-search-loader') as HTMLDivElement;
    const jobSearchOutput = document.getElementById('job-search-output') as HTMLDivElement;

    const displayJobPostings = (jobs: any[]) => {
        jobSearchOutput.innerHTML = '';
        if (jobs.length === 0) {
            jobSearchOutput.innerHTML = '<p>No job postings found matching your criteria.</p>';
            return;
        }
        jobs.forEach(job => {
            const card = document.createElement('div');
            card.className = 'job-card';
            card.innerHTML = `
                <h3>${job.title}</h3>
                <div class="job-meta">
                    <div class="job-meta-item"><i class="fas fa-building"></i> ${job.company}</div>
                    <div class="job-meta-item"><i class="fas fa-map-marker-alt"></i> ${job.location}</div>
                </div>
                <div class="job-description"><p>${job.summary}</p></div>
                 <div class="job-meta" style="margin-top: 1rem;">
                    <span class="job-meta-item"><i class="fas fa-briefcase"></i> ${job.experienceLevel}</span>
                    <span class="job-meta-item"><i class="fas fa-users"></i> ${job.companySize}</span>
                    <span class="job-meta-item"><i class="fas fa-calendar-alt"></i> Posted ${job.datePosted}</span>
                </div>
            `;
            jobSearchOutput.appendChild(card);
        });
    };

    jobSearchButton.addEventListener('click', async () => {
        jobSearchLoader.style.display = 'flex';
        jobSearchOutput.innerHTML = '';
        jobSearchButton.disabled = true;

        const criteria = {
            keywords: (document.getElementById('keywords-input') as HTMLInputElement).value,
            location: (document.getElementById('location-input') as HTMLInputElement).value,
            experience: (document.getElementById('experience-level') as HTMLSelectElement).value,
            companySize: (document.getElementById('company-size') as HTMLSelectElement).value,
            datePosted: (document.getElementById('date-posted') as HTMLSelectElement).value,
        };

        if (!criteria.keywords) {
            jobSearchOutput.innerHTML = '<p class="error">Please enter a job title or keywords.</p>';
            jobSearchLoader.style.display = 'none';
            jobSearchButton.disabled = false;
            return;
        }

        const prompt = `
            Act as a job search engine. Generate 5 fictional but highly realistic job postings based on the following criteria.
            - Keywords: ${criteria.keywords}
            - Location: ${criteria.location || 'Any'}
            - Experience Level: ${criteria.experience}
            - Company Size: ${criteria.companySize}
            - Date Posted: Within the last ${criteria.datePosted}

            For each job, provide a title, company name, location, a 2-3 sentence summary, the experience level, company size, and date posted.
        `;

        try {
            const ai = getGenAIClient();
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: prompt,
                config: {
                    responseMimeType: 'application/json',
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            jobs: {
                                type: Type.ARRAY,
                                items: {
                                    type: Type.OBJECT,
                                    properties: {
                                        title: { type: Type.STRING },
                                        company: { type: Type.STRING },
                                        location: { type: Type.STRING },
                                        summary: { type: Type.STRING },
                                        experienceLevel: { type: Type.STRING },
                                        companySize: { type: Type.STRING },
                                        datePosted: { type: Type.STRING }
                                    },
                                    required: ['title', 'company', 'location', 'summary', 'experienceLevel', 'companySize', 'datePosted']
                                }
                            }
                        },
                        required: ['jobs']
                    }
                }
            });
            const results = JSON.parse(response.text);
            displayJobPostings(results.jobs);
        } catch (error) {
            handleApiError(error, jobSearchOutput);
        } finally {
            jobSearchLoader.style.display = 'none';
            jobSearchButton.disabled = false;
        }
    });

    // --- CAREER ROADMAP ---
    const careerGoalInput = document.getElementById('career-goal-input') as HTMLInputElement;
    const roadmapLoader = document.getElementById('roadmap-loader') as HTMLDivElement;
    const roadmapOutput = document.getElementById('roadmap-output') as HTMLDivElement;
    const roadmapActions = document.getElementById('roadmap-actions') as HTMLDivElement;
    const exportRoadmapButton = document.getElementById('export-roadmap-button') as HTMLButtonElement;

    generateRoadmapButton.addEventListener('click', async () => {
        const goal = careerGoalInput.value.trim();
        if (!goal) {
            roadmapOutput.innerHTML = '<p class="error">Please enter a career goal.</p>';
            return;
        }

        roadmapLoader.style.display = 'flex';
        roadmapOutput.innerHTML = '';
        roadmapActions.style.display = 'none';
        generateRoadmapButton.disabled = true;
        
        const prompt = `
          Generate a detailed career roadmap for someone wanting to become a "${goal}".
          The roadmap should have a clear title and a series of milestones.
          Each milestone must have a main topic and a list of specific sub-topics or skills to learn.
        `;
        
        try {
            const ai = getGenAIClient();
            const response = await ai.models.generateContent({
                model: 'gemini-2.5-flash',
                contents: prompt,
                config: {
                    responseMimeType: 'application/json',
                    responseSchema: {
                        type: Type.OBJECT,
                        properties: {
                            title: { type: Type.STRING },
                            milestones: {
                                type: Type.ARRAY,
                                items: {
                                    type: Type.OBJECT,
                                    properties: {
                                        topic: { type: Type.STRING },
                                        subtopics: { type: Type.ARRAY, items: { type: Type.STRING } }
                                    },
                                    required: ['topic', 'subtopics']
                                }
                            }
                        },
                        required: ['title', 'milestones']
                    }
                }
            });

            const roadmapData = JSON.parse(response.text);
            displayRoadmap(roadmapData, roadmapOutput);
            roadmapActions.style.display = 'block';

        } catch (error) {
            handleApiError(error, roadmapOutput);
        } finally {
            roadmapLoader.style.display = 'none';
            generateRoadmapButton.disabled = false;
        }
    });

    exportRoadmapButton.addEventListener('click', async () => {
        exportRoadmapButton.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Exporting...';
        exportRoadmapButton.disabled = true;

        try {
            const canvas = await html2canvas(roadmapOutput.querySelector('.roadmap-container')!, {
                scale: 2,
                backgroundColor: '#ffffff'
            });
            const link = document.createElement('a');
            link.download = 'career-roadmap.png';
            link.href = canvas.toDataURL('image/png');
            link.click();
        } catch (error) {
            console.error("Failed to export roadmap:", error);
        } finally {
            exportRoadmapButton.innerHTML = '<i class="fas fa-camera-retro"></i> Export as Image';
            exportRoadmapButton.disabled = false;
        }
    });
});