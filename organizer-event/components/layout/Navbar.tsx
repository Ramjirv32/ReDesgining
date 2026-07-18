'use client';

import Link from 'next/link';

export default function Navbar() {
    return (
        <header
            className="hidden md:flex sticky top-0 z-50 w-full border-b border-zinc-200 h-[70px] items-center"
            style={{
                background: '#FFFFFF'
            }}
        >
            <div className="w-full h-full flex items-center justify-between px-[37px]">
                {/* Left: Logo */}
                <div className="flex items-center gap-3 md:gap-8 min-w-max">
                    <Link href="/" className="flex items-center">
                        <img
                            src="/ticpin-logo-black.png"
                            alt="Ticpin Logo"
                            className="h-4 md:h-7 w-auto object-contain"
                            style={{ width: "auto" }}
                        />
                    </Link>
                </div>
            </div>
        </header>
    );
}
