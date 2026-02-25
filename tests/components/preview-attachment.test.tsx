import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PreviewAttachment } from "@/components/preview-attachment";

describe("PreviewAttachment", () => {
	describe("input variant (default)", () => {
		it("renders image attachment with Image component", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "test-image.jpg",
						url: "https://example.com/image.jpg",
						contentType: "image/jpeg",
					}}
				/>,
			);

			const image = screen.getByRole("img");
			expect(image.getAttribute("alt")).toBe("test-image.jpg");
		});

		it("renders audio attachment with play icon", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "test-audio.mp3",
						url: "https://example.com/audio.mp3",
						contentType: "audio/mpeg",
					}}
				/>,
			);

			expect(screen.getByText("Audio")).toBeTruthy();
		});

		it("renders generic file attachment", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "test-file.pdf",
						url: "https://example.com/file.pdf",
						contentType: "application/pdf",
					}}
				/>,
			);

			expect(screen.getByText("File")).toBeTruthy();
		});

		it("renders file name in overlay", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "my-document.pdf",
						url: "https://example.com/file.pdf",
						contentType: "application/pdf",
					}}
				/>,
			);

			expect(screen.getByText("my-document.pdf")).toBeTruthy();
		});

		it("renders loader when uploading", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "test-file.pdf",
						url: "https://example.com/file.pdf",
						contentType: "application/pdf",
					}}
					isUploading={true}
				/>,
			);

			expect(screen.getByTestId("input-attachment-loader")).toBeTruthy();
		});
	});

	describe("message variant", () => {
		it("renders audio attachment with native audio player", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "voice-message.mp3",
						url: "https://example.com/audio.mp3",
						contentType: "audio/mpeg",
					}}
					variant="message"
				/>,
			);

			const audioElement = document.querySelector("audio");
			expect(audioElement).toBeTruthy();
			expect(audioElement?.getAttribute("src")).toBe(
				"https://example.com/audio.mp3",
			);
			expect(audioElement?.hasAttribute("controls")).toBe(true);
			expect(audioElement?.getAttribute("preload")).toBe("metadata");
		});

		it("renders audio player with file name label", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "voice-message.mp3",
						url: "https://example.com/audio.mp3",
						contentType: "audio/mpeg",
					}}
					variant="message"
				/>,
			);

			expect(screen.getByText("voice-message.mp3")).toBeTruthy();
		});

		it("renders image attachment as thumbnail in message variant", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "photo.jpg",
						url: "https://example.com/photo.jpg",
						contentType: "image/jpeg",
					}}
					variant="message"
				/>,
			);

			const image = screen.getByRole("img");
			expect(image.getAttribute("alt")).toBe("photo.jpg");
		});

		it("renders generic file as thumbnail in message variant", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "document.pdf",
						url: "https://example.com/document.pdf",
						contentType: "application/pdf",
					}}
					variant="message"
				/>,
			);

			expect(screen.getByText("File")).toBeTruthy();
		});

		it("handles audio/ogg content type", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "voice.ogg",
						url: "https://example.com/voice.ogg",
						contentType: "audio/ogg",
					}}
					variant="message"
				/>,
			);

			const audioElement = document.querySelector("audio");
			expect(audioElement).toBeTruthy();
		});

		it("handles audio/wav content type", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "recording.wav",
						url: "https://example.com/recording.wav",
						contentType: "audio/wav",
					}}
					variant="message"
				/>,
			);

			const audioElement = document.querySelector("audio");
			expect(audioElement).toBeTruthy();
		});
	});

	describe("edge cases", () => {
		it("handles undefined contentType", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: "unknown-file",
						url: "https://example.com/unknown",
						contentType: undefined,
					}}
				/>,
			);

			expect(screen.getByText("File")).toBeTruthy();
		});

		it("handles undefined name with image", () => {
			render(
				<PreviewAttachment
					attachment={{
						name: undefined,
						url: "https://example.com/image.jpg",
						contentType: "image/jpeg",
					}}
				/>,
			);

			const image = screen.getByRole("img");
			expect(image.getAttribute("alt")).toBe("An image attachment");
		});
	});
});
