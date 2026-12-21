// Automated tests always use an empty in-memory database.
import {openDatabase} from './localDatabase.mjs'
export {admin,other} from './localDatabase.mjs'
export const {db,asUser,once}=await openDatabase()
