/**
 * Simple frontend encryption for AI API keys
 * Uses XOR cipher with a fixed key for basic obfuscation
 * Note: This is NOT cryptographically secure, but provides basic protection
 * against casual inspection of localStorage
 */

const ENCRYPTION_KEY = 'ol-ai-encryption-key-2024'

/**
 * Encode a string to base64 (UTF-8 safe)
 */
function utf8ToBase64(str: string): string {
  try {
    return btoa(unescape(encodeURIComponent(str)))
  } catch (e) {
    return btoa(str)
  }
}

/**
 * Decode a base64 string to UTF-8 (safe)
 */
function base64ToUtf8(base64: string): string {
  try {
    return decodeURIComponent(escape(atob(base64)))
  } catch (e) {
    try {
      return atob(base64)
    } catch (e2) {
      return ''
    }
  }
}

/**
 * XOR cipher with repeating key
 */
function xorCipher(text: string, key: string): string {
  let result = ''
  for (let i = 0; i < text.length; i++) {
    const textChar = text.charCodeAt(i)
    const keyChar = key.charCodeAt(i % key.length)
    result += String.fromCharCode(textChar ^ keyChar)
  }
  return result
}

/**
 * Encrypt a string
 * @param plainText - The plain text to encrypt
 * @returns Base64 encoded encrypted string
 */
export function encrypt(plainText: string): string {
  if (!plainText) return ''
  
  try {
    const xored = xorCipher(plainText, ENCRYPTION_KEY)
    return utf8ToBase64(xored)
  } catch (error) {
    console.error('Encryption failed:', error)
    return ''
  }
}

/**
 * Decrypt a string
 * @param encryptedText - The base64 encoded encrypted string
 * @returns Decrypted plain text
 */
export function decrypt(encryptedText: string): string {
  if (!encryptedText) return ''
  
  try {
    const xored = xorCipher(base64ToUtf8(encryptedText), ENCRYPTION_KEY)
    return xored
  } catch (error) {
    console.error('Decryption failed:', error)
    return ''
  }
}

/**
 * Test if a string can be decrypted (basic validation)
 */
export function isValidEncryptedData(encryptedText: string): boolean {
  if (!encryptedText) return false
  try {
    const decrypted = decrypt(encryptedText)
    return decrypted.length > 0
  } catch {
    return false
  }
}
