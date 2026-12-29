// @ts-check
/** @param {string} s */
const norm=s=>s.toLowerCase().replace(/\s+(?:variable|regular|thin|extra\s?light|light|medium|semi\s?bold|bold|black)$/i,'').replace(/[^\p{L}\p{N}]/gu,'')

/**
 * @typedef {{familyName:string, glyphCount:number, isCustomFont:boolean}} PlatformFont
 * @typedef {{family:string, generic:boolean, web:boolean, required:boolean, supported:boolean}} Face
 * @param {Face} face
 * @param {PlatformFont[]} fonts
 * @param {string} text
 */
export function decideGlyphs(face,fonts,text){
 const used=fonts.filter(u=>u.glyphCount>0)
 if(!used.length)return
 const expected=norm(face.family)
 /** @param {PlatformFont} font */
 const matches=font=>face.generic?!font.isCustomFont:
   !!expected&&[expected,expected+'variable'].includes(norm(font.familyName))&&(!face.web||font.isCustomFont)
 const families=used.map(u=>u.familyName)
 const evidence={family:face.family,families,required:face.required,web:face.web}
 if(!used.some(matches)){
   const mandatory=face.required||face.web
   return {status:mandatory?'failed':'partial',
     code:mandatory?'font.required.substituted':'font.optional.substituted',
     localOnly:used.every(u=>!u.isCustomFont),evidence}
 }
 if(!face.supported)return {status:'failed',code:'font.variant.missing',evidence}
 // A separate symbol face is normal. Letters and digits still need the requested face.
 const other=used.filter(u=>!matches(u)).reduce((n,u)=>n+u.glyphCount,0)
 const symbols=text.match(/[^\p{L}\p{N}\s]/gu)?.length||0
 if(other>symbols)return {status:'partial',code:'font.glyphs.mixed',evidence}
 return {status:'verified',code:'font.verified',evidence}
}
