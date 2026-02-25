import Image from "next/image";
import type { Attachment } from "@/modules/chats/domain";
import { Loader } from "./elements/loader";
import { CrossSmallIcon, PlayIcon } from "./icons";
import { Button } from "./ui/button";

export const PreviewAttachment = ({
	attachment,
	isUploading = false,
	onRemove,
	variant = "input",
}: {
	attachment: Attachment;
	isUploading?: boolean;
	onRemove?: () => void;
	variant?: "input" | "message";
}) => {
	const { name, url, contentType } = attachment;
	const isAudio = contentType?.startsWith("audio");
	const isImage = contentType?.startsWith("image");

	if (isAudio && variant === "message") {
		return (
			<div className="flex max-w-[280px] flex-col gap-1 rounded-lg border bg-muted p-2">
				{/* biome-ignore lint/a11y/useMediaCaption: user-uploaded audio lacks caption tracks */}
				<audio className="h-8 w-full" controls preload="metadata" src={url} />
				<span className="truncate text-muted-foreground text-xs">{name}</span>
			</div>
		);
	}

	return (
		<div
			className="group relative size-16 overflow-hidden rounded-lg border bg-muted"
			data-testid="input-attachment-preview"
		>
			{isImage ? (
				<Image
					alt={name ?? "An image attachment"}
					className="size-full object-cover"
					height={64}
					src={url}
					width={64}
				/>
			) : isAudio ? (
				<div className="flex size-full flex-col items-center justify-center gap-0.5 text-muted-foreground">
					<PlayIcon size={20} />
					<span className="text-[8px]">Audio</span>
				</div>
			) : (
				<div className="flex size-full items-center justify-center text-muted-foreground text-xs">
					File
				</div>
			)}

			{isUploading && (
				<div
					className="absolute inset-0 flex items-center justify-center bg-black/50"
					data-testid="input-attachment-loader"
				>
					<Loader size={16} />
				</div>
			)}

			{onRemove && !isUploading && (
				<Button
					className="absolute top-0.5 right-0.5 size-4 rounded-full p-0 opacity-0 transition-opacity group-hover:opacity-100"
					onClick={onRemove}
					size="sm"
					variant="destructive"
				>
					<CrossSmallIcon size={8} />
				</Button>
			)}

			<div className="absolute inset-x-0 bottom-0 truncate bg-linear-to-t from-black/80 to-transparent px-1 py-0.5 text-[10px] text-white">
				{name}
			</div>
		</div>
	);
};
