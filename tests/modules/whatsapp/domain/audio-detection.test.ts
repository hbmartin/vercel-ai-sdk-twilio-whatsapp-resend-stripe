import { describe, expect, it } from "vitest";
import {
	getAudioAttachments,
	hasAudioAttachment,
	isAudioAttachment,
	isSupportedAudioType,
} from "@/modules/whatsapp/domain/audio-detection";

describe("audio-detection", () => {
	describe("isSupportedAudioType", () => {
		it("returns true for audio/ogg", () => {
			expect(isSupportedAudioType("audio/ogg")).toBe(true);
		});

		it("returns true for audio/mpeg", () => {
			expect(isSupportedAudioType("audio/mpeg")).toBe(true);
		});

		it("returns true for audio/mp3", () => {
			expect(isSupportedAudioType("audio/mp3")).toBe(true);
		});

		it("returns true for audio/wav", () => {
			expect(isSupportedAudioType("audio/wav")).toBe(true);
		});

		it("returns true for audio/webm", () => {
			expect(isSupportedAudioType("audio/webm")).toBe(true);
		});

		it("returns true for audio/mp4", () => {
			expect(isSupportedAudioType("audio/mp4")).toBe(true);
		});

		it("returns true for audio/m4a", () => {
			expect(isSupportedAudioType("audio/m4a")).toBe(true);
		});

		it("returns true for audio/aac", () => {
			expect(isSupportedAudioType("audio/aac")).toBe(true);
		});

		it("returns true for audio/x-m4a", () => {
			expect(isSupportedAudioType("audio/x-m4a")).toBe(true);
		});

		it("returns true regardless of case", () => {
			expect(isSupportedAudioType("AUDIO/OGG")).toBe(true);
			expect(isSupportedAudioType("Audio/Mpeg")).toBe(true);
		});

		it("returns false for image types", () => {
			expect(isSupportedAudioType("image/jpeg")).toBe(false);
			expect(isSupportedAudioType("image/png")).toBe(false);
		});

		it("returns false for video types", () => {
			expect(isSupportedAudioType("video/mp4")).toBe(false);
		});

		it("returns false for unsupported audio types", () => {
			expect(isSupportedAudioType("audio/flac")).toBe(false);
		});

		it("returns false for empty string", () => {
			expect(isSupportedAudioType("")).toBe(false);
		});

		it("returns true for supported audio type with MIME parameters", () => {
			expect(isSupportedAudioType("audio/ogg; codecs=opus")).toBe(true);
			expect(isSupportedAudioType("audio/mpeg; charset=utf-8")).toBe(true);
		});

		it("returns false for unsupported audio type with MIME parameters", () => {
			expect(isSupportedAudioType("audio/flac; param=1")).toBe(false);
		});

		it("returns true for mixed-case parameterized content-type", () => {
			expect(isSupportedAudioType("AUDIO/OGG; codecs=opus")).toBe(true);
			expect(isSupportedAudioType("Audio/Mpeg; Charset=UTF-8")).toBe(true);
		});
	});

	describe("isAudioAttachment", () => {
		it("returns true for ogg audio attachment", () => {
			expect(
				isAudioAttachment({
					name: "voice.ogg",
					url: "https://example.com/voice.ogg",
					contentType: "audio/ogg",
				}),
			).toBe(true);
		});

		it("returns true for mpeg audio attachment", () => {
			expect(
				isAudioAttachment({
					name: "audio.mp3",
					url: "https://example.com/audio.mp3",
					contentType: "audio/mpeg",
				}),
			).toBe(true);
		});

		it("returns false for image attachment", () => {
			expect(
				isAudioAttachment({
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				}),
			).toBe(false);
		});

		it("returns false for video attachment", () => {
			expect(
				isAudioAttachment({
					name: "video.mp4",
					url: "https://example.com/video.mp4",
					contentType: "video/mp4",
				}),
			).toBe(false);
		});
	});

	describe("getAudioAttachments", () => {
		it("returns empty array when no attachments", () => {
			expect(getAudioAttachments([])).toEqual([]);
		});

		it("returns empty array when no audio attachments", () => {
			const attachments = [
				{
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				},
				{
					name: "document.pdf",
					url: "https://example.com/doc.pdf",
					contentType: "application/pdf",
				},
			];
			expect(getAudioAttachments(attachments)).toEqual([]);
		});

		it("returns only audio attachments", () => {
			const audioAttachment = {
				name: "voice.ogg",
				url: "https://example.com/voice.ogg",
				contentType: "audio/ogg",
			};
			const attachments = [
				{
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				},
				audioAttachment,
				{
					name: "document.pdf",
					url: "https://example.com/doc.pdf",
					contentType: "application/pdf",
				},
			];
			expect(getAudioAttachments(attachments)).toEqual([audioAttachment]);
		});

		it("returns all audio attachments when multiple exist", () => {
			const audio1 = {
				name: "voice1.ogg",
				url: "https://example.com/voice1.ogg",
				contentType: "audio/ogg",
			};
			const audio2 = {
				name: "voice2.mp3",
				url: "https://example.com/voice2.mp3",
				contentType: "audio/mpeg",
			};
			const attachments = [
				audio1,
				{
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				},
				audio2,
			];
			expect(getAudioAttachments(attachments)).toEqual([audio1, audio2]);
		});
	});

	describe("hasAudioAttachment", () => {
		it("returns false for empty array", () => {
			expect(hasAudioAttachment([])).toBe(false);
		});

		it("returns false when no audio attachments", () => {
			const attachments = [
				{
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				},
			];
			expect(hasAudioAttachment(attachments)).toBe(false);
		});

		it("returns true when audio attachment exists", () => {
			const attachments = [
				{
					name: "image.jpg",
					url: "https://example.com/image.jpg",
					contentType: "image/jpeg",
				},
				{
					name: "voice.ogg",
					url: "https://example.com/voice.ogg",
					contentType: "audio/ogg",
				},
			];
			expect(hasAudioAttachment(attachments)).toBe(true);
		});

		it("returns true when only audio attachments exist", () => {
			const attachments = [
				{
					name: "voice.ogg",
					url: "https://example.com/voice.ogg",
					contentType: "audio/ogg",
				},
			];
			expect(hasAudioAttachment(attachments)).toBe(true);
		});
	});
});
