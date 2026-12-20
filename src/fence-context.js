/**
 * Values shared by every component rendered inside one fence: `t` translates a
 * message key and `code` is the program being rendered.
 */
import { createContext, useContext } from 'react'

export const FenceContext = createContext({ t: key => key, code: '' })

export const useFence = () => useContext(FenceContext)
