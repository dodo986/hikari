import { useId, useState, type InputHTMLAttributes } from 'react'
import { useT } from '../../i18n/t'
import { Glyph } from './Glyph'
import { IconPlaque } from './IconPlaque'
import { Plaque } from './Plaque'
import styles from './TextField.module.css'

export interface TextFieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  label?: string
  help?: string
  error?: string
  mono?: boolean
  secret?: boolean
  wide?: boolean
  leadingIcon?: string
  onChange: (value: string) => void
}

export function TextField({
  id: providedId,
  label,
  help,
  error,
  mono = false,
  secret = false,
  wide = false,
  leadingIcon,
  disabled = false,
  type = 'text',
  className,
  value,
  onChange,
  'aria-describedby': callerDescribedBy,
  ...rest
}: TextFieldProps) {
  const generatedId = useId()
  const id = providedId ?? generatedId
  const errorId = `${id}-error`
  const helpId = `${id}-help`
  const describedBy = [callerDescribedBy, error ? errorId : help ? helpId : undefined].filter(Boolean).join(' ')
  const t = useT()
  const [revealed, setRevealed] = useState(false)
  const resolvedType = secret ? (revealed ? 'text' : 'password') : type

  return (
    <div className={[styles.fieldGroup, wide ? styles.wide : '', className ?? ''].filter(Boolean).join(' ')}>
      {label ? (
        <label htmlFor={id} className={['l-type-label', styles.label].join(' ')}>
          {label}
        </label>
      ) : null}
      <span className={['l-focus-ring', styles.ring].join(' ')}>
        <div
          className={[
            'l-cut',
            styles.frame,
            error ? styles.error : '',
            disabled ? styles.disabled : '',
          ]
            .filter(Boolean)
            .join(' ')}
        >
          {leadingIcon ? <Glyph name={leadingIcon} size={18} className={styles.leadingIcon} /> : null}
          <input
            {...rest}
            id={id}
            type={resolvedType}
            value={value}
            disabled={disabled}
            aria-invalid={error ? true : rest['aria-invalid']}
            aria-describedby={describedBy || undefined}
            onChange={(event) => onChange(event.target.value)}
            className={[styles.input, mono ? styles.mono : ''].filter(Boolean).join(' ')}
          />
          {secret ? (
            <IconPlaque
              kind="quiet"
              size="small"
              icon={revealed ? 'visibility_off' : 'visibility'}
              label={revealed ? t('Hide') : t('Show')}
              disabled={disabled}
              onClick={() => setRevealed((prev) => !prev)}
            />
          ) : null}
        </div>
      </span>
      {error ? (
        <p id={errorId} className={['l-type-caption', styles.help, styles.helpError].join(' ')}>
          {error}
        </p>
      ) : help ? (
        <p id={helpId} className={['l-type-caption', styles.help].join(' ')}>{help}</p>
      ) : null}
    </div>
  )
}

export interface SearchFieldProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  ariaLabel?: string
  className?: string
  wide?: boolean
}

export function SearchField({
  value,
  onChange,
  placeholder,
  ariaLabel,
  className,
  wide = false,
}: SearchFieldProps) {
  const t = useT()
  return (
    <div
      className={[styles.fieldGroup, styles.searchWrap, wide ? styles.wide : '', className ?? '']
        .filter(Boolean)
        .join(' ')}
    >
      <span className={['l-focus-ring', styles.ring].join(' ')}>
        <div className={['l-cut', 'l-pill-56', styles.frame, styles.searchFrame].join(' ')}>
          <Glyph name="search" size={20} className={styles.leadingIcon} />
          <input
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder={placeholder ?? t('Filter titles...')}
            aria-label={ariaLabel ?? placeholder ?? t('Filter titles')}
            className={styles.input}
          />
          {value ? (
            <IconPlaque
              kind="quiet"
              size="small"
              icon="close"
              label={t('Clear search')}
              onClick={() => onChange('')}
            />
          ) : null}
        </div>
      </span>
    </div>
  )
}

export interface PathFieldProps {
  label?: string
  value: string
  onChange: (value: string) => void
  onPick: () => void | Promise<void>
  pickLabel?: string
  placeholder?: string
  help?: string
  disabled?: boolean
  wide?: boolean
  className?: string
}

export function PathField({
  label,
  value,
  onChange,
  onPick,
  pickLabel,
  placeholder,
  help,
  disabled = false,
  wide = false,
  className,
}: PathFieldProps) {
  const t = useT()
  return (
    <div className={[styles.fieldGroup, wide ? styles.wide : '', className ?? ''].filter(Boolean).join(' ')}>
      <div className={styles.rowWithAction}>
        <TextField
          label={label}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          help={help}
          mono
          wide
          disabled={disabled}
        />
        <div style={{ alignSelf: label ? 'center' : 'stretch', paddingBlockStart: label ? '20px' : '0' }}>
          <Plaque kind="line" icon="folder_open" disabled={disabled} onClick={() => void onPick()}>
            {pickLabel ?? t('Browse')}
          </Plaque>
        </div>
      </div>
    </div>
  )
}
