import React, { useState } from 'react'
import { Check } from 'lucide-react'
import { isLightColor } from '@shared/color-utils'

interface ColorPaletteBarProps {
  colors: string[]
  compact?: boolean
  onCopied?: (hex: string) => void
}

export const ColorPaletteBar: React.FC<ColorPaletteBarProps> = ({
  colors,
  compact = false,
  onCopied
}) => {
  const [copiedHex, setCopiedHex] = useState<string | null>(null)

  if (!colors || colors.length === 0) return null

  const handleCopy = async (hex: string, e: React.MouseEvent) => {
    e.stopPropagation()
    try {
      await navigator.clipboard.writeText(hex)
      setCopiedHex(hex)
      onCopied?.(hex)
      setTimeout(() => setCopiedHex((curr) => (curr === hex ? null : curr)), 1200)
    } catch {
      // ignore clipboard errors
    }
  }

  return (
    <div className="palette-strip" title="点击色块复制 HEX 色值到剪贴板">
      {colors.map((hex) => {
        const light = isLightColor(hex)
        const textColor = light ? '#26221E' : '#FAF7F2'
        const isCopied = copiedHex === hex
        return (
          <button
            key={hex}
            className="color-swatch"
            style={{
              backgroundColor: hex,
              color: textColor,
              minWidth: compact ? 22 : 58,
              height: compact ? 20 : 24,
              padding: compact ? 0 : '0 7px'
            }}
            onClick={(e) => void handleCopy(hex, e)}
            title={`点击复制 ${hex}`}
          >
            {isCopied ? (
              <Check size={12} />
            ) : compact ? null : (
              hex
            )}
          </button>
        )
      })}
    </div>
  )
}
