interface InviteCreateFormProps {
	email: string;
	name: string;
	phone: string;
	externalSource: string;
	externalRef: string;
	phoneError: string | undefined;
	onEmailChange: (value: string) => void;
	onNameChange: (value: string) => void;
	onPhoneChange: (value: string) => void;
	onPhoneBlur: () => void;
	onExternalSourceChange: (value: string) => void;
	onExternalRefChange: (value: string) => void;
	onCreate: () => void;
	onCancel: () => void;
}

export function InviteCreateForm({
	email,
	name,
	phone,
	externalSource,
	externalRef,
	phoneError,
	onEmailChange,
	onNameChange,
	onPhoneChange,
	onPhoneBlur,
	onExternalSourceChange,
	onExternalRefChange,
	onCreate,
	onCancel,
}: InviteCreateFormProps) {
	return (
		<div className="mb-6 rounded-lg border bg-card p-4">
			<h2 className="mb-4 font-semibold">Create New Invite</h2>
			<div className="grid gap-4 md:grid-cols-2">
				<div>
					<label className="mb-1 block text-sm" htmlFor="email">
						Email *
					</label>
					<input
						className="w-full rounded-lg border bg-background px-3 py-2"
						id="email"
						onChange={(event) => onEmailChange(event.target.value)}
						placeholder="email@example.com"
						type="email"
						value={email}
					/>
				</div>
				<div>
					<label className="mb-1 block text-sm" htmlFor="name">
						Name *
					</label>
					<input
						className="w-full rounded-lg border bg-background px-3 py-2"
						id="name"
						onChange={(event) => onNameChange(event.target.value)}
						placeholder="John Doe"
						type="text"
						value={name}
					/>
				</div>
				<div>
					<label className="mb-1 block text-sm" htmlFor="phone">
						Phone *
					</label>
					<input
						className={`w-full rounded-lg border bg-background px-3 py-2 ${phoneError ? "border-red-500" : ""}`}
						id="phone"
						onBlur={onPhoneBlur}
						onChange={(event) => onPhoneChange(event.target.value)}
						placeholder="+1234567890"
						type="tel"
						value={phone}
					/>
					{phoneError && (
						<p className="mt-1 text-red-400 text-sm">{phoneError}</p>
					)}
				</div>
				<div>
					<label className="mb-1 block text-sm" htmlFor="externalSource">
						External Source *
					</label>
					<input
						className="w-full rounded-lg border bg-background px-3 py-2"
						id="externalSource"
						onChange={(event) => onExternalSourceChange(event.target.value)}
						placeholder="attio"
						type="text"
						value={externalSource}
					/>
				</div>
				<div>
					<label className="mb-1 block text-sm" htmlFor="externalRef">
						External Ref *
					</label>
					<input
						className="w-full rounded-lg border bg-background px-3 py-2"
						id="externalRef"
						onChange={(event) => onExternalRefChange(event.target.value)}
						placeholder="record-id"
						type="text"
						value={externalRef}
					/>
				</div>
			</div>
			<div className="mt-4 flex gap-2">
				<button
					className="rounded-lg bg-primary px-4 py-2 text-primary-foreground"
					onClick={onCreate}
					type="button"
				>
					Create
				</button>
				<button
					className="rounded-lg border px-4 py-2"
					onClick={onCancel}
					type="button"
				>
					Cancel
				</button>
			</div>
		</div>
	);
}
